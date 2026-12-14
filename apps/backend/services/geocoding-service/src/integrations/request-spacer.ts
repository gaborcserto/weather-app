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

// Callers reserve the next start before waiting, so concurrent callers never share an interval; a
// caller that would wait too long is refused without a reservation, keeping waits bounded. An
// abandoned reservation stays taken, which only lengthens the spacing.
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
