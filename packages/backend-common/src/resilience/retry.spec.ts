import { afterEach, describe, expect, it, vi } from 'vitest';

import { retry } from './retry';

describe('retry', () => {
  afterEach(() => vi.useRealTimers());

  it('retries eligible failures at most once', async () => {
    vi.useFakeTimers();
    const operation = vi.fn().mockRejectedValueOnce(new Error('transient')).mockResolvedValue('ok');

    const result = retry(operation, () => true, {
      deadlineMs: 1000,
    });

    await vi.advanceTimersByTimeAsync(300);

    await expect(result).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('aborts work at the deadline', async () => {
    vi.useFakeTimers();
    let received: AbortSignal | undefined;

    const result = retry(
      (signal) =>
        new Promise((_resolve, reject) => {
          received = signal;
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
      () => true,
      { deadlineMs: 200 },
    );

    const assertion = expect(result).rejects.toThrow('Request deadline exceeded');
    await vi.advanceTimersByTimeAsync(200);
    await assertion;

    expect(received?.aborted).toBe(true);
  });

  it('does not retry a permanent failure', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('permanent'));

    await expect(
      retry(operation, () => false, {
        deadlineMs: 100,
      }),
    ).rejects.toThrow('permanent');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('preserves the caller cancellation reason while waiting to retry', async () => {
    vi.useFakeTimers();
    const caller = new AbortController();
    const reason = new Error('caller cancelled');
    const operation = vi.fn().mockRejectedValue(new Error('transient'));
    const result = retry(operation, () => true, { deadlineMs: 1000, signal: caller.signal });
    const assertion = expect(result).rejects.toBe(reason);

    await vi.advanceTimersByTimeAsync(0);
    caller.abort(reason);
    await assertion;
    await vi.advanceTimersByTimeAsync(1000);

    expect(operation).toHaveBeenCalledTimes(1);
  });
});
