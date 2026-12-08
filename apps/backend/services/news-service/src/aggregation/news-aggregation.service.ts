import { Injectable } from '@nestjs/common';

import { NEWS_AGGREGATE_DEADLINE_MS } from '@weather-news/backend-common';
import type {
  NewsResponse,
  NewsSourceOutcome,
  NewsUnavailableReason,
} from '@weather-news/contracts';

import { NewsFeedService, type RetrievedNewsFeed } from '../feed/news-feed.service';
import { InvalidNewsFeedError } from '../feed/parsing/news-feed.parser';
import { NewsXmlError } from '../feed/parsing/xml/news-xml.parser';
import { FeedRequestError } from '../feed/transport/news-feed.client';
import { NewsSourceRegistry } from '../sources/news-source.registry';
import { aggregateArticles } from './aggregate-articles';

const CONCURRENCY = 4;

@Injectable()
export class NewsAggregationService {
  constructor(
    private readonly registry: NewsSourceRegistry,
    private readonly feeds: NewsFeedService,
  ) {}

  async aggregate(request: unknown, signal?: AbortSignal): Promise<NewsResponse> {
    const sources = this.registry.select(request);
    signal?.throwIfAborted();
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), NEWS_AGGREGATE_DEADLINE_MS);
    const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
    const results: Array<RetrievedNewsFeed | undefined> = new Array(sources.length);
    const outcomes: NewsSourceOutcome[] = sources.map(({ id }) => ({
      sourceId: id,
      status: 'unavailable',
      reason: 'timeout',
    }));
    let next = 0;

    const worker = async (): Promise<void> => {
      while (!combined.aborted && next < sources.length) {
        const index = next++;
        const source = sources[index];
        if (!source) {
          return;
        }
        try {
          const feed = await this.feeds.retrieve(source.id, combined);
          if (combined.aborted) {
            continue;
          }
          results[index] = feed;
          outcomes[index] = { sourceId: source.id, status: 'available', freshness: feed.freshness };
        } catch (error) {
          outcomes[index] = {
            sourceId: source.id,
            status: 'unavailable',
            reason: deadline.signal.aborted ? 'timeout' : reason(error),
          };
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, sources.length) }, worker));
      signal?.throwIfAborted();

      return {
        articles: aggregateArticles(results.flatMap((feed) => (feed ? [feed.articles] : []))),
        sources: outcomes,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

function reason(error: unknown): NewsUnavailableReason {
  if (error instanceof InvalidNewsFeedError || error instanceof NewsXmlError) {
    return 'invalid_data';
  }
  if (error instanceof FeedRequestError) {
    if (error.code === 'CAPACITY') {
      return 'capacity';
    }
    if (error.code === 'TIMEOUT' || error.code === 'CANCELLED') {
      return 'timeout';
    }
    if (error.code === 'INVALID_RESPONSE' || error.code === 'TOO_LARGE') {
      return 'invalid_data';
    }
  }

  return 'provider_error';
}
