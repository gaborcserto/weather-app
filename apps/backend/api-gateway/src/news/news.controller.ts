import {
  BadRequestException,
  Controller,
  GatewayTimeoutException,
  Get,
  Inject,
  InternalServerErrorException,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ApiBadRequestResponse,
  ApiExtraModels,
  ApiGatewayTimeoutResponse,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  catchError,
  defer,
  firstValueFrom,
  throwError,
  throwIfEmpty,
  timeout,
  TimeoutError,
} from 'rxjs';

import { newsTcpTimeout } from '@weather-news/backend-common';
import {
  InvalidNewsRequestError,
  newsPatterns,
  NEWS_SOURCE_ID_MAX_LENGTH,
  NEWS_SOURCE_SELECTION_LIMIT,
  validateNewsRequest,
  type NewsCatalogTcpRequest,
  type NewsRequest,
  type NewsResponse,
  type NewsSourceCatalog,
  type NewsTcpRequest,
} from '@weather-news/contracts';

import { ApiErrorModel } from '../openapi/models/common.models';
import {
  NewsCatalogModel,
  NewsResponseModel,
  AvailableNewsSourceModel,
  UnavailableNewsSourceModel,
} from '../openapi/models/news.models';

type CorrelatedRequest = Request & { requestId: string };
const maxSelectionLength = NEWS_SOURCE_SELECTION_LIMIT * (NEWS_SOURCE_ID_MAX_LENGTH + 1) - 1;

@Controller('api/v1/news')
@ApiTags('News')
@ApiExtraModels(ApiErrorModel, AvailableNewsSourceModel, UnavailableNewsSourceModel)
export class NewsController {
  private readonly timeoutMs = newsTcpTimeout();

  constructor(@Inject('NEWS') private readonly client: ClientProxy) {}

  @Get('sources')
  @ApiOperation({ operationId: 'getNewsSources', summary: 'List enabled News sources' })
  @ApiOkResponse({
    type: NewsCatalogModel,
    description: 'Only sources enabled by server configuration are returned.',
    example: {
      sources: [
        {
          id: 'dw-en',
          name: 'Deutsche Welle English',
          language: 'en',
          category: null,
          region: 'european',
        },
      ],
    },
  })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  sources(@Req() request: CorrelatedRequest): Promise<NewsSourceCatalog> {
    const payload: NewsCatalogTcpRequest = { requestId: request.requestId };

    return this.send<NewsSourceCatalog>(newsPatterns.sources, payload);
  }

  @Get('articles')
  @ApiOperation({
    operationId: 'getNewsArticles',
    summary: 'Aggregate articles from explicitly selected sources',
  })
  @ApiQuery({
    name: 'sources',
    required: true,
    type: String,
    maxLength: maxSelectionLength,
    example: '444,dw-en,guardian-world',
    description:
      'Comma-separated enabled source identifiers; an empty value selects no sources. Between 0 and 10 unique identifiers are accepted.',
  })
  @ApiOkResponse({
    type: NewsResponseModel,
    description:
      'Articles are ordered by publication time descending, with undated entries last and ties resolved by source ID, article ID, URL, then title. Duplicate URLs and source-scoped article identifiers are removed, then the response is capped at 100. Source outcomes preserve request order. Unavailable sources, including when all selected sources are unavailable, are represented in sources while the aggregate response remains HTTP 200. Successful empty feeds are available outcomes with no articles.',
    examples: {
      partial: {
        summary: 'Partial result with one unavailable source',
        value: {
          articles: [
            {
              id: 'dw-en:example-1',
              sourceId: 'dw-en',
              title: 'Example headline',
              url: 'https://example.com/news/example-1',
              publishedAt: '2026-01-01T10:00:00.000Z',
            },
          ],
          sources: [
            {
              sourceId: 'dw-en',
              status: 'available',
              freshness: {
                retrievedAt: '2026-01-01T10:00:00.000Z',
                staleAt: '2026-01-01T10:15:00.000Z',
                isStale: false,
              },
            },
            { sourceId: 'guardian-world', status: 'unavailable', reason: 'provider_error' },
          ],
        },
      },
      allUnavailable: {
        summary: 'All selected sources unavailable is still a valid aggregate response',
        value: {
          articles: [],
          sources: [{ sourceId: 'dw-en', status: 'unavailable', reason: 'timeout' }],
        },
      },
      emptyFeed: {
        summary: 'Successful feed with no articles',
        value: {
          articles: [],
          sources: [
            {
              sourceId: 'dw-en',
              status: 'available',
              freshness: {
                retrievedAt: '2026-01-01T10:00:00.000Z',
                staleAt: '2026-01-01T10:15:00.000Z',
                isStale: false,
              },
            },
          ],
        },
      },
      stale: {
        summary: 'A permitted stale source result remains explicitly identified',
        value: {
          articles: [],
          sources: [
            {
              sourceId: 'dw-en',
              status: 'available',
              freshness: {
                retrievedAt: '2025-12-31T10:00:00.000Z',
                staleAt: '2026-01-01T10:00:00.000Z',
                isStale: true,
              },
            },
          ],
        },
      },
      emptySelection: { summary: 'No selected sources', value: { articles: [], sources: [] } },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  articles(
    @Query() query: Record<string, unknown>,
    @Req() request: CorrelatedRequest,
  ): Promise<NewsResponse> {
    const payload: NewsTcpRequest = { ...readSelection(query), requestId: request.requestId };

    return this.send<NewsResponse>(newsPatterns.articles, payload);
  }

  private send<Response>(
    pattern: string,
    payload: NewsCatalogTcpRequest | NewsTcpRequest,
  ): Promise<Response> {
    return firstValueFrom(
      defer(() => this.client.send<Response>(pattern, payload)).pipe(
        timeout(this.timeoutMs),
        throwIfEmpty(),
        catchError((error: unknown) => throwError(() => newsFailure(error))),
      ),
    );
  }
}

function readSelection(query: Record<string, unknown>): NewsRequest {
  const { sources } = query;
  if (
    Object.keys(query).some((key) => key !== 'sources') ||
    typeof sources !== 'string' ||
    sources.length > maxSelectionLength
  ) {
    throw new BadRequestException();
  }

  try {
    return validateNewsRequest({ sourceIds: sources === '' ? [] : sources.split(',') });
  } catch (error) {
    if (error instanceof InvalidNewsRequestError) {
      throw new BadRequestException();
    }

    throw error;
  }
}

function newsFailure(error: unknown): Error {
  if (error instanceof TimeoutError) {
    return new GatewayTimeoutException();
  }
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === 'INVALID_NEWS_REQUEST') {
      return new BadRequestException();
    }
    if (error.code === 'INTERNAL_ERROR') {
      return new InternalServerErrorException();
    }
  }

  return new ServiceUnavailableException();
}
