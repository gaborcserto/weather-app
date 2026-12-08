import {
  BadRequestException,
  Controller,
  HttpException,
  Get,
  Inject,
  Query,
  Req,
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

import { tcpTimeout } from '@weather-news/backend-common';
import {
  GEOCODING_RESULT_LIMIT,
  geocodingPatterns,
  InvalidGeocodingRequestError,
  validateGeocodingSearch,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';

@Controller('api/v1/geocoding')
export class GeocodingController {
  constructor(@Inject('GEOCODING') private readonly client: ClientProxy) {}

  @Get('search')
  search(
    @Query() query: unknown,
    @Req() request: Request & { requestId: string },
  ): Promise<GeocodingSearchResponse> {
    if (!isRecord(query)) {
      throw new BadRequestException();
    }

    const values = query;

    if (
      Object.keys(values).some((key) => !['query', 'language', 'limit'].includes(key)) ||
      (values.limit !== undefined &&
        (typeof values.limit !== 'string' || !/^(?:[1-9]|10)$/.test(values.limit)))
    ) {
      throw new BadRequestException();
    }

    let search;

    try {
      search = validateGeocodingSearch({
        query: values.query,
        language: values.language,
        limit: values.limit === undefined ? GEOCODING_RESULT_LIMIT : Number(values.limit),
      });
    } catch (error) {
      if (error instanceof InvalidGeocodingRequestError) {
        throw new BadRequestException();
      }

      throw error;
    }

    const payload = { requestId: request.requestId, ...search };

    return firstValueFrom(
      defer(() =>
        this.client.send<GeocodingSearchResponse>(geocodingPatterns.search, payload),
      ).pipe(
        throwIfEmpty(),
        timeout(tcpTimeout()),
        catchError((error: unknown) =>
          throwError(() =>
            isRecord(error) && error.code === 'INVALID_GEOCODING_REQUEST'
              ? new BadRequestException()
              : geocodingFailure(error),
          ),
        ),
      ),
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function geocodingFailure(error: unknown): HttpException {
  if (error instanceof TimeoutError) {
    return new HttpException({ code: 'SERVICE_TIMEOUT' }, 504);
  }

  if (isRecord(error)) {
    switch (error.code) {
      case 'PROVIDER_INVALID_RESPONSE':
        return new HttpException({ code: error.code }, 502);
      case 'PROVIDER_TIMEOUT':
        return new HttpException({ code: error.code }, 504);
      case 'PROVIDER_UNAVAILABLE':
        return new HttpException({ code: error.code }, 503);
      case 'INTERNAL_ERROR':
        return new HttpException({ code: error.code }, 500);
    }
  }

  return new HttpException({ code: 'SERVICE_UNAVAILABLE' }, 503);
}
