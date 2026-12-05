export class ConcurrencyLimiter {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(
    private readonly concurrency: number,
    private readonly pendingLimit: number,
  ) {
    if (
      !Number.isSafeInteger(concurrency) ||
      concurrency < 1 ||
      !Number.isSafeInteger(pendingLimit) ||
      pendingLimit < 0
    ) {
      throw new Error('Invalid concurrency limits');
    }
  }

  async run<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    signal?.throwIfAborted();

    if (this.active >= this.concurrency) {
      if (this.queue.length >= this.pendingLimit) {
        throw new Error('Provider capacity reached');
      }

      await new Promise<void>((resolve, reject) => {
        const acquire = () => {
          signal?.removeEventListener('abort', abort);
          resolve();
        };

        const abort = () => {
          const index = this.queue.indexOf(acquire);
          if (index >= 0) {
            this.queue.splice(index, 1);
          }

          reject(signal?.reason);
        };

        this.queue.push(acquire);
        signal?.addEventListener('abort', abort, { once: true });

        if (signal?.aborted) {
          abort();
        }
      });
    } else {
      this.active++;
    }

    try {
      signal?.throwIfAborted();

      return await operation();
    } finally {
      const next = this.queue.shift();
      if (next) {
        next();
      } else {
        this.active--;
      }
    }
  }

  get pending(): number {
    return this.queue.length;
  }
}
