import { describe, expect, it, vi } from 'vitest';

import { RequestCoalescer } from './request-coalescer';

describe('RequestCoalescer', () => {
  it('limits distinct work and accepts new work after success', async () => {
    const coalescer = new RequestCoalescer<string>(1);
    let release: (value: string) => void = () => {
      throw new Error('Operation did not start');
    };
    const operation = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    const first = coalescer.run('first', operation);
    const duplicate = coalescer.run('first', operation);

    await expect(coalescer.run('second', operation)).rejects.toThrow('Request capacity reached');
    expect(operation).toHaveBeenCalledTimes(1);
    release('done');
    await expect(first).resolves.toBe('done');
    await expect(duplicate).resolves.toBe('done');
    expect(coalescer.size).toBe(0);
    await expect(coalescer.run('second', async () => 'next')).resolves.toBe('next');
  });

  it('shares identical work and releases the key after rejection', async () => {
    const coalescer = new RequestCoalescer<string>(1);
    const operation = vi.fn(() => Promise.reject<string>(new Error('failed')));

    const first = coalescer.run('same', operation);
    const second = coalescer.run('same', operation);

    expect(operation).toHaveBeenCalledTimes(1);
    await expect(first).rejects.toThrow('failed');
    await expect(second).rejects.toThrow('failed');
    expect(coalescer.size).toBe(0);
  });
});
