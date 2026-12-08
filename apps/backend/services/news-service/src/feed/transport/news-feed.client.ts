import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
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

interface FeedValidators {
  readonly sourceId: string;
  readonly url: string;
  readonly etag?: string;
  readonly lastModified?: string;
}

export type ValidatorToken = object;

export interface FeedResponse {
  readonly status: 200 | 304;
  readonly body: Uint8Array;
  readonly validator?: ValidatorToken;
  readonly headers: Readonly<Record<string, string>>;
  readonly redirected?: boolean;
}

interface RetentionReceipt {
  readonly source: NewsSourceDefinition;
  readonly conditional?: { token: ValidatorToken; validators: FeedValidators };
  invalidated: boolean;
}

const issuedValidators = new Map<ValidatorToken, FeedValidators>();

const MAX_VALIDATOR_TOKENS = 1000;

const activeRetention = new Set<RetentionReceipt>();

const MAX_BYTES = 1024 * 1024;

const TIMEOUT_MS = 3000;

const dnsLimiter = new ConcurrencyLimiter(4, 10);

const retrievalLimiter = new ConcurrencyLimiter(4, 10);

const metadata = [
  'content-type',
  'cache-control',
  'etag',
  'last-modified',
  'date',
  'age',
  'expires',
  'vary',
] as const;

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

function validValidators(value: FeedValidators): boolean {
  const etag = value.etag;
  const modified = value.lastModified;

  return (
    (etag !== undefined || modified !== undefined) &&
    (etag === undefined ||
      (typeof etag === 'string' &&
        etag.length <= 512 &&
        /^(?:W\/)?"[\x21\x23-\x7e]*"$/.test(etag))) &&
    (modified === undefined ||
      (typeof modified === 'string' &&
        modified.length <= 64 &&
        new Date(modified).toUTCString() === modified))
  );
}

function revokeValidators({ id, feedUrl }: NewsSourceDefinition): void {
  for (const receipt of activeRetention) {
    if (receipt.source.id === id && receipt.source.feedUrl === feedUrl) {
      receipt.invalidated = true;
    }
  }

  for (const [token, validators] of issuedValidators) {
    if (validators.sourceId === id && validators.url === feedUrl) {
      issuedValidators.delete(token);
    }
  }
}

function selectedHeaders(headers: IncomingHttpHeaders): Readonly<Record<string, string>> {
  const result: Record<string, string> = {};

  for (const key of metadata) {
    const value = headers[key];

    if (typeof value === 'string' && value.length <= 2048) {
      result[key] = value;
    }
  }

  return result;
}

function consumeBody(
  res: IncomingMessage,
  resolve: (value: FeedResponse | { location: string }) => void,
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
  res.on('end', () =>
    resolve({
      status: 200,
      body: Buffer.concat(chunks),
      headers: selectedHeaders(res.headers),
    }),
  );
}

function handleResponse(
  res: IncomingMessage,
  validators: FeedValidators | undefined,
  resolve: (value: FeedResponse | { location: string }) => void,
  reject: (error: Error) => void,
): void {
  const status = res.statusCode;

  if (
    [res.headers['cache-control'], res.headers.vary].some(
      (value) => typeof value === 'string' && value.length > 2048,
    )
  ) {
    res.destroy();
    reject(new FeedRequestError('INVALID_RESPONSE'));

    return;
  }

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
  if (status === 304 && validators && (validators.etag || validators.lastModified)) {
    res.destroy();
    resolve({ status: 304, body: new Uint8Array(), headers: selectedHeaders(res.headers) });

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
  validators?: FeedValidators,
): Promise<FeedResponse | { location: string }> {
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
          ...(validators?.etag ? { 'if-none-match': validators.etag } : {}),
          ...(validators?.lastModified ? { 'if-modified-since': validators.lastModified } : {}),
        },
      },
      (res) => handleResponse(res, validators, resolve, reject),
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

function retainResponse(result: FeedResponse, url: URL, receipt: RetentionReceipt): FeedResponse {
  const { source, conditional } = receipt;
  const headers = { ...result.headers };
  const cacheControl = headers['cache-control'] ?? '';
  const allow =
    source.cachePolicy === 'revalidate' &&
    !receipt.invalidated &&
    (!conditional || issuedValidators.get(conditional.token) === conditional.validators) &&
    !/(?:^|,)\s*(?:no-store|private)(?:\s*(?:=|,|$))/i.test(cacheControl) &&
    !(headers.vary ?? '').split(',').some((value) => value.trim() === '*') &&
    url.href === source.feedUrl;

  if (!allow) {
    revokeValidators(source);
  }

  const candidate = {
    sourceId: source.id,
    url: source.feedUrl,
    etag: headers.etag,
    lastModified: headers['last-modified'],
  };
  delete headers.etag;
  delete headers['last-modified'];

  if (allow && validValidators(candidate)) {
    const validator = Object.freeze({});

    if (conditional) {
      issuedValidators.delete(conditional.token);
    }
    if (issuedValidators.size >= MAX_VALIDATOR_TOKENS) {
      const oldest = issuedValidators.keys().next().value;
      if (oldest) {
        issuedValidators.delete(oldest);
      }
    }

    issuedValidators.set(validator, candidate);

    return { ...result, headers, validator };
  }

  return { ...result, headers };
}

async function retrieve(receipt: RetentionReceipt, signal: AbortSignal): Promise<FeedResponse> {
  const { source, conditional } = receipt;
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
    const hopValidators =
      url.href === conditional?.validators.url ? conditional.validators : undefined;

    if (conditional && hopValidators && issuedValidators.get(conditional.token) !== hopValidators) {
      throw new FeedRequestError('INVALID_RESPONSE');
    }

    let result;
    try {
      result = await fetchHop(url, address, signal, hopValidators);
    } catch (error) {
      revokeValidators(source);
      throw error;
    }

    if (!('location' in result)) {
      const response = retainResponse(result, url, receipt);

      return url.href === source.feedUrl ? response : { ...response, redirected: true };
    }

    revokeValidators(source);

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

  async get(sourceId: string, signal?: AbortSignal, token?: ValidatorToken): Promise<FeedResponse> {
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
      const validators = token ? issuedValidators.get(token) : undefined;

      if (
        token &&
        (!validators ||
          source.cachePolicy !== 'revalidate' ||
          validators.sourceId !== sourceId ||
          validators.url !== source.feedUrl)
      ) {
        throw new FeedRequestError('INVALID_RESPONSE');
      }

      return await retrievalLimiter.run(async () => {
        const receipt: RetentionReceipt = {
          source,
          conditional: token && validators ? { token, validators } : undefined,
          invalidated: false,
        };
        activeRetention.add(receipt);

        try {
          return await retrieve(receipt, controller.signal);
        } finally {
          activeRetention.delete(receipt);
        }
      }, controller.signal);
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
