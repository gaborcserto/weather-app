import { describe, expect, it, vi } from 'vitest';

import { ConcurrencyLimiter } from './concurrency-limiter';

describe('ConcurrencyLimiter', () => {
  it('reserves a released slot for the queued operation', async () => {
    const limiter = new ConcurrencyLimiter(1, 2);

    let releaseFirst: () => void = () => undefined;
    let releaseSecond: () => void = () => undefined;

    const first = limiter.run(
      () =>
        new Promise<void>((resolve) => {
          releaseFirst = resolve;
        }),
    );

    const second = limiter.run(
      () =>
        new Promise<void>((resolve) => {
          releaseSecond = resolve;
        }),
    );

    releaseFirst();
    await first;
    const thirdOperation = vi.fn(async () => undefined);
    const third = limiter.run(thirdOperation);
    await Promise.resolve();

    expect(thirdOperation).not.toHaveBeenCalled();

    releaseSecond();
    await Promise.all([second, third]);

    expect(thirdOperation).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid limits', () => {
    expect(() => new ConcurrencyLimiter(0, 1)).toThrow('Invalid concurrency limits');
    expect(() => new ConcurrencyLimiter(1, -1)).toThrow('Invalid concurrency limits');
  });

  it('removes a cancelled queued operation without consuming a slot', async () => {
    const limiter = new ConcurrencyLimiter(1, 1);

    let release: () => void = () => undefined;

    const first = limiter.run(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    const controller = new AbortController();
    const operation = vi.fn(async () => undefined);
    const queued = limiter.run(operation, controller.signal);
    controller.abort(new Error('cancelled'));

    await expect(queued).rejects.toThrow('cancelled');
    expect(limiter.pending).toBe(0);

    release();
    await first;
    await limiter.run(operation);

    expect(operation).toHaveBeenCalledTimes(1);
  });
});
