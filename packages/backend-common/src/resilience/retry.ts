import type { RetryOptions } from './retry.types';

export class RetryDeadlineError extends Error {
  constructor() {
    super('Request deadline exceeded');
    this.name = 'RetryDeadlineError';
  }
}

export async function retry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  eligible: (error: unknown) => boolean,
  options: RetryOptions,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new RetryDeadlineError()), options.deadlineMs);

  const abort = () => controller.abort(options.signal?.reason);

  options.signal?.addEventListener('abort', abort, { once: true });

  if (options.signal?.aborted) {
    abort();
  }

  const random = options.random ?? Math.random;

  try {
    for (let attempt = 0; ; attempt++) {
      controller.signal.throwIfAborted();

      try {
        return await abortable(operation(controller.signal), controller.signal);
      } catch (error) {
        controller.signal.throwIfAborted();

        if (attempt >= options.maxRetries || !eligible(error)) {
          throw error;
        }

        const exponential = Math.min(options.maxDelayMs, options.baseDelayMs * 2 ** attempt);
        const delay = Math.min(options.maxDelayMs, Math.floor(exponential * (0.5 + random())));

        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            controller.signal.removeEventListener('abort', cancel);
            resolve();
          }, delay);

          const cancel = () => {
            clearTimeout(timeout);
            reject(controller.signal.reason);
          };

          controller.signal.addEventListener('abort', cancel, { once: true });

          if (controller.signal.aborted) {
            cancel();
          }
        });
      }
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}

function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener('abort', abort);
      reject(signal.reason);
    };

    signal.addEventListener('abort', abort, { once: true });

    if (signal.aborted) {
      abort();
    }

    operation
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort))
      .catch(() => undefined);
  });
}
