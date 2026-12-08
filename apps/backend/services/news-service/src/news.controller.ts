import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import {
  InvalidNewsRequestError,
  newsPatterns,
  type NewsResponse,
  type NewsSourceCatalog,
} from '@weather-news/contracts';

import { NewsAggregationService } from './aggregation/news-aggregation.service';
import { NewsSourceRegistry } from './sources/news-source.registry';

@Controller()
export class NewsController {
  constructor(
    private readonly registry: NewsSourceRegistry,
    private readonly aggregation: NewsAggregationService,
  ) {}

  @MessagePattern(newsPatterns.sources)
  sources(@Payload() request: unknown): NewsSourceCatalog {
    const fields = readRequest(request, 'news-sources-request');
    if (Object.keys(fields).length !== 0) {
      throw new RpcException({ code: 'INVALID_NEWS_REQUEST' });
    }

    return { sources: this.registry.catalog() };
  }

  @MessagePattern(newsPatterns.articles)
  async articles(@Payload() request: unknown): Promise<NewsResponse> {
    const fields = readRequest(request, 'news-articles-request');
    try {
      return await this.aggregation.aggregate(fields);
    } catch (error) {
      throw new RpcException({
        code: error instanceof InvalidNewsRequestError ? 'INVALID_NEWS_REQUEST' : 'INTERNAL_ERROR',
      });
    }
  }
}

function readRequest(request: unknown, event: string): Record<string, unknown> {
  if (
    !request ||
    typeof request !== 'object' ||
    Array.isArray(request) ||
    !('requestId' in request)
  ) {
    throw new RpcException({ code: 'INVALID_NEWS_REQUEST' });
  }
  const { requestId, ...fields } = request;
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(requestId)) {
    throw new RpcException({ code: 'INVALID_NEWS_REQUEST' });
  }
  Logger.log({ requestId, event }, 'news-service');

  return fields;
}
