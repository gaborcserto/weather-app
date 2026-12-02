import { RequestCoalescer } from './request-coalescer';

describe('RequestCoalescer', () => {
  it('shares identical work and releases the key after rejection', async () => {
    const coalescer = new RequestCoalescer<string>(1);
    const operation = jest.fn(() => Promise.reject<string>(new Error('failed')));

    const first = coalescer.run('same', operation);
    const second = coalescer.run('same', operation);

    expect(operation).toHaveBeenCalledTimes(1);
    await expect(first).rejects.toThrow('failed');
    await expect(second).rejects.toThrow('failed');
    expect(coalescer.size).toBe(0);
  });
});
