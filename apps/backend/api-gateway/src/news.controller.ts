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

type CorrelatedRequest = Request & { requestId: string };
const maxSelectionLength = NEWS_SOURCE_SELECTION_LIMIT * (NEWS_SOURCE_ID_MAX_LENGTH + 1) - 1;

@Controller('api/v1/news')
export class NewsController {
  private readonly timeoutMs = newsTcpTimeout();

  constructor(@Inject('NEWS') private readonly client: ClientProxy) {}

  @Get('sources')
  sources(@Req() request: CorrelatedRequest): Promise<NewsSourceCatalog> {
    const payload: NewsCatalogTcpRequest = { requestId: request.requestId };

    return this.send<NewsSourceCatalog>(newsPatterns.sources, payload);
  }

  @Get('articles')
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
