/** A request could not start within the time it had left, because earlier requests hold the slots. */
export class RequestSpacingError extends Error {
  constructor() {
    super('Provider request interval unavailable within the deadline');
    this.name = 'RequestSpacingError';
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);

    signal.addEventListener('abort', cancel, { once: true });

    if (signal.aborted) {
      cancel();
    }
  });
}

/**
 * Starts provider requests at least `intervalMs` apart within this process, whatever their
 * concurrency. Each caller reserves the next free start time before waiting, so concurrent callers
 * never share an interval. A caller that would have to wait longer than it may is refused at once,
 * without a reservation, so waiting stays bounded and no unbounded queue builds up. A reservation
 * abandoned through its signal stays taken, which only ever lengthens the spacing.
 */
export class RequestSpacer {
  private nextStart = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly intervalMs: number,
    private readonly now: () => number = Date.now,
  ) {
    if (!Number.isFinite(intervalMs) || intervalMs < 0) {
      throw new Error('Invalid request interval');
    }
  }

  async reserve(maxWaitMs: number, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();

    const now = this.now();
    const start = Math.max(now, this.nextStart);
    const wait = start - now;

    if (wait > maxWaitMs) {
      throw new RequestSpacingError();
    }

    this.nextStart = start + this.intervalMs;

    if (wait > 0) {
      await delay(wait, signal);
    }
  }
}
