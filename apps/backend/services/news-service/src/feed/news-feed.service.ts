import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';

import type { DataFreshness, NewsArticle } from '@weather-news/contracts';

import { NEWS_IMAGES_ENABLED } from '../sources/news-images.config';
import { NewsSourceRegistry } from '../sources/news-source.registry';
import { processNewsFeed } from './parsing/news-feed.parser';
import { FeedRequestError, NewsFeedClient } from './transport/news-feed.client';

export interface RetrievedNewsFeed {
  readonly articles: readonly NewsArticle[];
  readonly freshness: DataFreshness;
}

export class NewsSourceError extends Error {
  constructor(readonly code: 'UNKNOWN_SOURCE' | 'DISABLED_SOURCE') {
    super(code);
    this.name = 'NewsSourceError';
  }
}

@Injectable()
export class NewsFeedService implements OnModuleDestroy {
  private readonly shutdownController = new AbortController();

  constructor(
    private readonly registry: NewsSourceRegistry,
    private readonly client: NewsFeedClient,
    @Inject(NEWS_IMAGES_ENABLED) private readonly imagesEnabled = false,
  ) {}

  onModuleDestroy(): void {
    this.shutdownController.abort();
  }

  async retrieve(sourceId: string, signal?: AbortSignal): Promise<RetrievedNewsFeed> {
    const source = this.registry.find(sourceId);

    if (!source) {
      throw new NewsSourceError('UNKNOWN_SOURCE');
    }
    if (!source.enabled) {
      throw new NewsSourceError('DISABLED_SOURCE');
    }

    const requestSignal = signal
      ? AbortSignal.any([signal, this.shutdownController.signal])
      : this.shutdownController.signal;

    if (requestSignal.aborted) {
      throw new FeedRequestError('CANCELLED');
    }

    const body = await this.client.get(source.id, requestSignal);
    const retrievedAt = new Date().toISOString();

    return {
      articles: processNewsFeed(body, source, this.imagesEnabled),
      freshness: { retrievedAt, staleAt: retrievedAt, isStale: false },
    };
  }
}
