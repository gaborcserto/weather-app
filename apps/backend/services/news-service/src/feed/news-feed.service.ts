import { Injectable, type OnModuleDestroy } from '@nestjs/common';

import type { DataFreshness, NewsArticle, NewsSource } from '@weather-news/contracts';

import { NewsSourceRegistry } from '../sources/news-source.registry';
import { NewsFeedCache, type CachedFeed } from './cache/news-feed-cache';
import { NewsFeedClient } from './transport/news-feed.client';

export interface RetrievedNewsFeed {
  readonly source: NewsSource;
  readonly articles: readonly NewsArticle[];
  readonly headers: Readonly<Record<string, string>>;
  readonly freshness: DataFreshness;
  readonly cacheStatus: CachedFeed['cacheStatus'];
}

export class NewsSourceError extends Error {
  constructor(readonly code: 'UNKNOWN_SOURCE' | 'DISABLED_SOURCE') {
    super(code);
    this.name = 'NewsSourceError';
  }
}

@Injectable()
export class NewsFeedService implements OnModuleDestroy {
  private readonly cache: NewsFeedCache;
  constructor(
    private readonly registry: NewsSourceRegistry,
    client: NewsFeedClient,
  ) {
    this.cache = new NewsFeedCache(client);
  }

  onModuleDestroy(): void {
    this.cache.shutdown();
  }

  async retrieve(sourceId: string, signal?: AbortSignal): Promise<RetrievedNewsFeed> {
    const source = this.registry.find(sourceId);

    if (!source) {
      throw new NewsSourceError('UNKNOWN_SOURCE');
    }
    if (!source.enabled) {
      throw new NewsSourceError('DISABLED_SOURCE');
    }

    const response = await this.cache.retrieve(source, signal);

    return {
      source: {
        id: source.id,
        name: source.name,
        language: source.language,
        category: source.category,
        region: source.region,
      },
      articles: response.articles,
      headers: response.headers,
      freshness: response.freshness,
      cacheStatus: response.cacheStatus,
    };
  }
}
