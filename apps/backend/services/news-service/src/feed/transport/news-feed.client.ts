import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';

import { ConcurrencyLimiter } from '@weather-news/backend-common';

import { NewsSourceRegistry } from '../../sources/news-source.registry';
import type { NewsSourceDefinition } from '../../sources/news-sources';
import { isPublicAddress } from './public-address';

export type FeedErrorCode =
  | 'CAPACITY'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'INVALID_DESTINATION'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'TOO_LARGE';

const MAX_BYTES = 1024 * 1024;

const TIMEOUT_MS = 3000;

const dnsLimiter = new ConcurrencyLimiter(4, 10);

const retrievalLimiter = new ConcurrencyLimiter(4, 10);

export class FeedRequestError extends Error {
  constructor(readonly code: FeedErrorCode) {
    super(code);
    this.name = 'FeedRequestError';
  }
}

export function validatedAddress(addresses: readonly LookupAddress[]): LookupAddress {
  const first = addresses[0];
  if (
    !first ||
    addresses.some(
      (entry) => !isPublicAddress(entry.address) || isIP(entry.address) !== entry.family,
    )
  ) {
    throw new FeedRequestError('INVALID_DESTINATION');
  }

  return first;
}

function consumeBody(
  res: IncomingMessage,
  resolve: (value: Uint8Array | { location: string }) => void,
  reject: (error: Error) => void,
): void {
  const chunks: Buffer[] = [];
  let size = 0;

  res.on('data', (chunk: Buffer) => {
    size += chunk.length;

    if (size > MAX_BYTES) {
      reject(new FeedRequestError('TOO_LARGE'));
      res.destroy();

      return;
    }

    chunks.push(chunk);
  });
  res.on('error', reject);
  res.on('aborted', () => reject(new FeedRequestError('INVALID_RESPONSE')));
  res.on('end', () => resolve(Buffer.concat(chunks)));
}

function handleResponse(
  res: IncomingMessage,
  resolve: (value: Uint8Array | { location: string }) => void,
  reject: (error: Error) => void,
): void {
  const status = res.statusCode;

  if (status && [301, 302, 303, 307, 308].includes(status)) {
    const location = res.headers.location;
    res.destroy();

    if (!location || location.length > 2048 || /[\s\\]/u.test(location)) {
      reject(new FeedRequestError('INVALID_RESPONSE'));
    } else {
      resolve({ location });
    }

    return;
  }
  if (status !== 200) {
    res.destroy();
    reject(new FeedRequestError('HTTP_ERROR'));

    return;
  }

  const encoding = res.headers['content-encoding'];

  if (encoding && encoding.toLowerCase() !== 'identity') {
    res.destroy();
    reject(new FeedRequestError('INVALID_RESPONSE'));

    return;
  }

  const length = res.headers['content-length'];

  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BYTES)) {
    res.destroy();
    reject(new FeedRequestError('TOO_LARGE'));

    return;
  }

  consumeBody(res, resolve, reject);
}

function fetchHop(
  url: URL,
  { address, family }: LookupAddress,
  signal: AbortSignal,
): Promise<Uint8Array | { location: string }> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        agent: false,
        family,
        signal,
        servername: url.hostname,
        rejectUnauthorized: true,
        lookup: (_host, _options, callback) => callback(null, address, family),
        headers: {
          accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
          'accept-encoding': 'identity',
        },
      },
      (res) => handleResponse(res, resolve, reject),
    );

    req.on('error', reject);
    req.end();
  });
}

async function abortableLookup(host: string, signal: AbortSignal): Promise<LookupAddress[]> {
  signal.throwIfAborted();

  // Lookup cannot be cancelled by Node; racing prevents an abandoned result from starting a request.
  return await new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener('abort', abort);
      reject(new Error('aborted'));
    };

    signal.addEventListener('abort', abort, { once: true });

    if (signal.aborted) {
      abort();

      return;
    }

    void dnsLimiter
      .run(() => lookup(host, { all: true, order: 'verbatim' }), signal)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
}

async function retrieve(source: NewsSourceDefinition, signal: AbortSignal): Promise<Uint8Array> {
  let url = new URL(source.feedUrl);
  const allowedHosts = new Set([url.hostname, ...(source.redirectHosts ?? [])]);
  const visited = new Set<string>();

  for (let hop = 0; hop <= 3; hop++) {
    if (
      url.protocol !== 'https:' ||
      !allowedHosts.has(url.hostname) ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      isIP(url.hostname)
    ) {
      throw new FeedRequestError('INVALID_DESTINATION');
    }
    if (visited.has(url.href)) {
      throw new FeedRequestError('INVALID_DESTINATION');
    }

    visited.add(url.href);

    const address = validatedAddress(await abortableLookup(url.hostname, signal));
    const result = await fetchHop(url, address, signal);

    if (!('location' in result)) {
      return result;
    }

    if (hop === 3) {
      throw new FeedRequestError('INVALID_DESTINATION');
    }

    try {
      url = new URL(result.location, url);
    } catch {
      throw new FeedRequestError('INVALID_DESTINATION');
    }
  }

  throw new FeedRequestError('INVALID_DESTINATION');
}

/** A single-use connection per hop; never accepts a caller-supplied feed URL. */
export class NewsFeedClient {
  constructor(private readonly registry: NewsSourceRegistry) {}

  async get(sourceId: string, signal?: AbortSignal): Promise<Uint8Array> {
    const source = this.registry.select({ sourceIds: [sourceId] })[0];

    if (!source) {
      throw new FeedRequestError('INVALID_DESTINATION');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('timeout'), TIMEOUT_MS);
    const abort = () => controller.abort('cancelled');
    signal?.addEventListener('abort', abort, { once: true });

    if (signal?.aborted) {
      abort();
    }

    try {
      return await retrievalLimiter.run(
        () => retrieve(source, controller.signal),
        controller.signal,
      );
    } catch (error) {
      if (controller.signal.aborted) {
        throw new FeedRequestError(
          controller.signal.reason === 'timeout' ? 'TIMEOUT' : 'CANCELLED',
        );
      }
      if (error instanceof FeedRequestError) {
        throw error;
      }

      if (error instanceof Error && error.message === 'Provider capacity reached') {
        throw new FeedRequestError('CAPACITY');
      }

      throw new FeedRequestError('UNAVAILABLE');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
}
