import { retry } from './retry';

describe('retry', () => {
  afterEach(() => jest.useRealTimers());

  it('retries eligible failures at most once', async () => {
    jest.useFakeTimers();
    const operation = jest
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValue('ok');

    const result = retry(operation, () => true, {
      maxRetries: 1,
      baseDelayMs: 100,
      maxDelayMs: 100,
      deadlineMs: 1000,
      random: () => 0.5,
    });

    await jest.advanceTimersByTimeAsync(100);

    await expect(result).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('aborts work at the deadline', async () => {
    jest.useFakeTimers();
    let received: AbortSignal | undefined;

    const result = retry(
      (signal) =>
        new Promise((_resolve, reject) => {
          received = signal;
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
      () => true,
      { maxRetries: 1, baseDelayMs: 100, maxDelayMs: 100, deadlineMs: 200 },
    );

    const assertion = expect(result).rejects.toThrow('Request deadline exceeded');
    await jest.advanceTimersByTimeAsync(200);
    await assertion;

    expect(received?.aborted).toBe(true);
  });

  it('does not retry a permanent failure', async () => {
    const operation = jest.fn().mockRejectedValue(new Error('permanent'));

    await expect(
      retry(operation, () => false, {
        maxRetries: 1,
        baseDelayMs: 1,
        maxDelayMs: 1,
        deadlineMs: 100,
      }),
    ).rejects.toThrow('permanent');
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
