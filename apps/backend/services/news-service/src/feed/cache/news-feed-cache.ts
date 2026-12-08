import { BoundedTtlCache, RequestCoalescer } from '@weather-news/backend-common';
import type { DataFreshness, NewsArticle } from '@weather-news/contracts';

import type { NewsSourceDefinition } from '../../sources/news-sources';
import { processNewsFeed } from '../parsing/news-feed.parser';
import {
  FeedRequestError,
  NewsFeedClient,
  type FeedResponse,
  type ValidatorToken,
} from '../transport/news-feed.client';
import { httpCachePolicy } from './http-cache-policy';

interface Snapshot {
  readonly articles: readonly NewsArticle[];
  readonly headers: Readonly<Record<string, string>>;
  readonly validator?: ValidatorToken;
  readonly retrievedAt: number;
  readonly staleAt: number;
  readonly staleUntil: number;
}

export interface CachedFeed {
  readonly articles: readonly NewsArticle[];
  readonly headers: Readonly<Record<string, string>>;
  readonly freshness: DataFreshness;
  readonly cacheStatus: 'retrieved' | 'cached' | 'revalidated' | 'stale';
}

interface RefreshResult {
  readonly feed: CachedFeed;
  readonly shareable: boolean;
}

const CAPACITY = 32;
const VALIDATOR_RETENTION_MS = 60 * 60 * 1000;
const cacheHeaders = ['cache-control', 'date', 'age', 'expires', 'vary'] as const;

function safeHeaders(headers: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  return Object.freeze(
    Object.fromEntries(
      cacheHeaders.flatMap((name) => (headers[name] ? [[name, headers[name]]] : [])),
    ),
  );
}

function result(snapshot: Snapshot, cacheStatus: CachedFeed['cacheStatus']): CachedFeed {
  return {
    articles: snapshot.articles,
    headers: snapshot.headers,
    freshness: Object.freeze({
      retrievedAt: new Date(snapshot.retrievedAt).toISOString(),
      staleAt: new Date(snapshot.staleAt).toISOString(),
      isStale: cacheStatus === 'stale',
    }),
    cacheStatus,
  };
}

function mergedHeaders(
  response: FeedResponse,
  previous: Snapshot | undefined,
): Record<string, string> {
  const headers: Record<string, string> =
    response.status === 304 && previous ? { ...previous.headers } : {};

  if (response.status === 304) {
    delete headers.date;
    delete headers.age;
  }

  return Object.assign(headers, response.headers);
}

function readArticles(
  response: FeedResponse,
  previous: Snapshot | undefined,
  source: Readonly<NewsSourceDefinition>,
): readonly NewsArticle[] {
  if (response.status === 304 && previous) {
    return previous.articles;
  }

  return Object.freeze(
    processNewsFeed(response.body, source).map((article) => Object.freeze(article)),
  );
}

function waitForCaller<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return operation;
  }

  if (signal.aborted) {
    return Promise.reject(new FeedRequestError('CANCELLED'));
  }

  return new Promise((resolve, reject) => {
    const abort = () => reject(new FeedRequestError('CANCELLED'));
    signal.addEventListener('abort', abort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export class NewsFeedCache {
  private readonly snapshots = new BoundedTtlCache<Snapshot>(CAPACITY);
  private readonly pending = new RequestCoalescer<RefreshResult>(CAPACITY);
  private readonly shutdownController = new AbortController();

  constructor(private readonly client: NewsFeedClient) {}

  async retrieve(
    source: Readonly<NewsSourceDefinition>,
    signal?: AbortSignal,
  ): Promise<CachedFeed> {
    if (signal?.aborted || this.shutdownController.signal.aborted) {
      throw new FeedRequestError('CANCELLED');
    }

    if (source.cachePolicy === 'no-store') {
      return this.fetchUncached(source, signal);
    }

    const cached = this.snapshots.lookup(source.id);

    if (cached.status === 'fresh') {
      return result(cached.value, 'cached');
    }

    const previous = cached.status === 'expired' ? cached.value : undefined;
    let leader = false;
    const operation = this.pending
      .run(source.id, () => {
        leader = true;

        return this.refresh(source, previous);
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.message === 'Request capacity reached') {
          throw new FeedRequestError('CAPACITY');
        }

        throw error;
      });

    const refreshed = await waitForCaller(operation, signal);

    if (!leader && !refreshed.shareable) {
      return this.fetchUncached(source, signal);
    }

    return { ...refreshed.feed };
  }

  shutdown(): void {
    this.shutdownController.abort();
  }

  private async fetchUncached(
    source: Readonly<NewsSourceDefinition>,
    signal?: AbortSignal,
  ): Promise<CachedFeed> {
    const requestSignal = signal
      ? AbortSignal.any([signal, this.shutdownController.signal])
      : this.shutdownController.signal;
    const response = await this.client.get(source.id, requestSignal);

    if (response.status !== 200) {
      throw new FeedRequestError('INVALID_RESPONSE');
    }

    const now = Date.now();

    return {
      articles: processNewsFeed(response.body, source),
      headers: response.headers,
      freshness: {
        retrievedAt: new Date(now).toISOString(),
        staleAt: new Date(now).toISOString(),
        isStale: false,
      },
      cacheStatus: 'retrieved',
    };
  }

  private async refresh(
    source: Readonly<NewsSourceDefinition>,
    previous: Snapshot | undefined,
  ): Promise<RefreshResult> {
    const startedAt = Date.now();
    let response;

    try {
      response = await this.client.get(
        source.id,
        this.shutdownController.signal,
        previous?.validator,
      );
    } catch (error) {
      if (
        error instanceof FeedRequestError &&
        error.code === 'TIMEOUT' &&
        previous &&
        Date.now() >= previous.staleAt &&
        Date.now() < previous.staleUntil
      ) {
        const remaining = previous.staleAt + VALIDATOR_RETENTION_MS - Date.now();

        if (remaining > 0) {
          this.snapshots.set(source.id, { ...previous, validator: undefined }, 0, remaining);
        }

        return { feed: result(previous, 'stale'), shareable: true };
      }

      this.snapshots.delete(source.id);
      throw error;
    }

    return this.storeResponse(source, previous, response, startedAt);
  }

  private storeResponse(
    source: Readonly<NewsSourceDefinition>,
    previous: Snapshot | undefined,
    response: FeedResponse,
    startedAt: number,
  ): RefreshResult {
    const now = Date.now();

    if (response.status === 304 && !previous?.validator) {
      this.snapshots.delete(source.id);
      throw new FeedRequestError('INVALID_RESPONSE');
    }

    const metadata = mergedHeaders(response, previous);
    const policy = httpCachePolicy(metadata, now, startedAt);

    if (response.status === 304 && !policy.retain) {
      this.snapshots.delete(source.id);
      throw new FeedRequestError('INVALID_RESPONSE');
    }

    let articles: readonly NewsArticle[];

    try {
      articles = readArticles(response, previous, source);
    } catch (error) {
      this.snapshots.delete(source.id);
      throw error;
    }
    const retrievedAt = response.status === 304 && previous ? previous.retrievedAt : now;
    const staleAt = now + policy.freshForMs;
    const staleForMs = Math.min(policy.staleForMs, source.staleIfErrorMs ?? 0);
    const snapshot: Snapshot = {
      articles,
      headers: safeHeaders(metadata),
      validator: response.validator ?? (response.status === 304 ? previous?.validator : undefined),
      retrievedAt,
      staleAt,
      staleUntil: staleAt + staleForMs,
    };

    if (policy.retain && !response.redirected) {
      this.snapshots.set(
        source.id,
        snapshot,
        policy.freshForMs,
        policy.freshForMs + VALIDATOR_RETENTION_MS,
      );
    } else {
      this.snapshots.delete(source.id);
    }

    const feed = result(snapshot, response.status === 304 ? 'revalidated' : 'retrieved');

    return {
      feed:
        response.status === 200
          ? { ...feed, headers: Object.freeze({ ...response.headers }) }
          : feed,
      shareable: policy.retain && policy.freshForMs > 0 && !response.redirected,
    };
  }
}
