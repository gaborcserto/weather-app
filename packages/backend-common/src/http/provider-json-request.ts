export type ProviderTransportErrorCode =
  | 'HTTP_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE';

export class ProviderTransportError extends Error {
  constructor(
    readonly code: ProviderTransportErrorCode,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(code);
    this.name = 'ProviderTransportError';
  }
}

export interface ProviderRequestOptions {
  /** Rejects larger bodies as invalid; unbounded when omitted. */
  readonly maxBytes?: number;
  /** Extra request headers, such as the identifying User-Agent some providers require. */
  readonly headers?: Readonly<Record<string, string>>;
}

export async function providerJsonRequest(
  url: URL,
  timeoutMs: number | undefined,
  signal?: AbortSignal,
  options: ProviderRequestOptions = {},
): Promise<unknown> {
  const { maxBytes, headers } = options;
  const controller = new AbortController();
  const timer =
    timeoutMs === undefined ? undefined : setTimeout(() => controller.abort(), timeoutMs);

  const abort = () => controller.abort(signal?.reason);

  signal?.addEventListener('abort', abort, { once: true });

  if (signal?.aborted) {
    abort();
  }

  try {
    let response: Response;

    try {
      response = await fetch(url, { signal: controller.signal, redirect: 'manual', headers });
    } catch {
      throw new ProviderTransportError(controller.signal.aborted ? 'TIMEOUT' : 'NETWORK_ERROR');
    }

    if (!response.ok) {
      throw new ProviderTransportError(
        'HTTP_ERROR',
        response.status,
        parseRetryAfter(response.headers.get('retry-after')),
      );
    }

    try {
      if (maxBytes === undefined) {
        return await response.json();
      }

      const reader = response.body?.getReader();

      if (!reader) {
        throw new Error('Missing response body');
      }

      const chunks: Uint8Array[] = [];
      let size = 0;

      try {
        for (;;) {
          const part = await reader.read();

          if (part.done) {
            break;
          }

          size += part.value.byteLength;

          if (size > maxBytes) {
            await reader.cancel();
            throw new Error('Response too large');
          }

          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }

      const bytes = new Uint8Array(size);
      let offset = 0;

      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }

      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
    } catch {
      if (controller.signal.aborted) {
        throw new ProviderTransportError('TIMEOUT');
      }

      throw new ProviderTransportError('INVALID_RESPONSE');
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const seconds = /^\d+$/.test(value) ? Number(value) : NaN;
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();

  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}
