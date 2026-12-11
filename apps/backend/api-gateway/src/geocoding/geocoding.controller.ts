import {
  BadRequestException,
  Controller,
  HttpException,
  Get,
  Inject,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiExtraModels,
  ApiGatewayTimeoutResponse,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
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

import { tcpTimeout } from '@weather-news/backend-common';
import {
  GEOCODING_RESULT_LIMIT,
  geocodingPatterns,
  InvalidGeocodingRequestError,
  validateGeocodingLookup,
  validateGeocodingReverse,
  validateGeocodingSearch,
  type GeocodingLookupResponse,
  type GeocodingReverseResponse,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';

import { ApiErrorModel } from '../openapi/models/common.models';
import {
  GeocodingLookupResponseModel,
  GeocodingResponseModel,
  GeocodingReverseResponseModel,
} from '../openapi/models/geocoding.models';
import { transportFailureCause } from '../transport-error';

/** A plain decimal degree value: no exponent, hexadecimal, padding or more than 10 decimals. */
const DECIMAL_DEGREES = /^-?\d{1,3}(?:\.\d{1,10})?$/;
/** A canonical positive integer: no sign, padding, exponent or fraction. */
const LOCATION_ID = /^[1-9]\d{0,15}$/;

@Controller('api/v1/geocoding')
@ApiTags('Geocoding')
@ApiExtraModels(ApiErrorModel)
export class GeocodingController {
  constructor(@Inject('GEOCODING') private readonly client: ClientProxy) {}

  @Get('search')
  @ApiOperation({ operationId: 'searchLocations', summary: 'Search for locations' })
  @ApiQuery({
    name: 'query',
    required: true,
    minLength: 3,
    maxLength: 100,
    example: 'Budapest',
    description:
      'Unicode NFC text without surrounding whitespace or control characters; length is measured in Unicode code points.',
  })
  @ApiQuery({ name: 'language', required: true, enum: ['hu', 'en'] })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: {
      type: 'integer',
      minimum: 1,
      maximum: GEOCODING_RESULT_LIMIT,
      default: GEOCODING_RESULT_LIMIT,
    },
  })
  @ApiOkResponse({
    type: GeocodingResponseModel,
    description:
      'An empty locations array means no matches. Provider order and completeness may vary.',
    examples: {
      match: {
        summary: 'Location match',
        value: {
          locations: [
            {
              latitude: 47.4979,
              longitude: 19.0402,
              name: 'Budapest',
              country: 'Hungary',
              countryCode: 'HU',
              administrativeAreas: ['Budapest'],
              timezone: 'Europe/Budapest',
            },
          ],
          freshness: {
            retrievedAt: '2026-01-01T10:00:00.000Z',
            staleAt: '2026-01-02T10:00:00.000Z',
            isStale: false,
          },
        },
      },
      noMatches: {
        summary: 'No matches is a successful empty response',
        value: {
          locations: [],
          freshness: {
            retrievedAt: '2026-01-01T10:00:00.000Z',
            staleAt: '2026-01-02T10:00:00.000Z',
            isStale: false,
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiBadGatewayResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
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

    return this.send<GeocodingSearchResponse>(geocodingPatterns.search, {
      requestId: request.requestId,
      ...search,
    });
  }

  @Get('reverse')
  @ApiOperation({
    operationId: 'reverseGeocode',
    summary: 'Name the place containing a position',
    description:
      'Resolves WGS84 coordinates to a named, country-qualified place. The returned location keeps the requested coordinates; its timezone may be null.',
  })
  @ApiQuery({
    name: 'latitude',
    required: true,
    schema: { type: 'number', minimum: -90, maximum: 90 },
    example: 47.5,
  })
  @ApiQuery({
    name: 'longitude',
    required: true,
    schema: { type: 'number', minimum: -180, maximum: 180 },
    example: 19.04,
  })
  @ApiQuery({ name: 'language', required: true, enum: ['hu', 'en'] })
  @ApiOkResponse({
    type: GeocodingReverseResponseModel,
    description: 'A null location means no named place is known at the position, such as at sea.',
    examples: {
      match: {
        summary: 'Named place',
        value: {
          location: {
            latitude: 47.5,
            longitude: 19.04,
            name: 'Budapest',
            country: 'Hungary',
            countryCode: 'HU',
            administrativeAreas: [],
            timezone: null,
            extent: { south: 47.35, west: 18.93, north: 47.61, east: 19.34 },
          },
          freshness: {
            retrievedAt: '2026-01-01T10:00:00.000Z',
            staleAt: '2026-01-02T10:00:00.000Z',
            isStale: false,
          },
        },
      },
      noPlace: {
        summary: 'No named place is a successful null location',
        value: {
          location: null,
          freshness: {
            retrievedAt: '2026-01-01T10:00:00.000Z',
            staleAt: '2026-01-01T10:05:00.000Z',
            isStale: false,
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiBadGatewayResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  reverse(
    @Query() query: unknown,
    @Req() request: Request & { requestId: string },
  ): Promise<GeocodingReverseResponse> {
    if (
      !isRecord(query) ||
      Object.keys(query).some((key) => !['latitude', 'longitude', 'language'].includes(key)) ||
      !isDecimal(query.latitude) ||
      !isDecimal(query.longitude)
    ) {
      throw new BadRequestException();
    }

    let position;

    try {
      position = validateGeocodingReverse({
        latitude: Number(query.latitude),
        longitude: Number(query.longitude),
        language: query.language,
      });
    } catch (error) {
      if (error instanceof InvalidGeocodingRequestError) {
        throw new BadRequestException();
      }

      throw error;
    }

    return this.send<GeocodingReverseResponse>(geocodingPatterns.reverse, {
      requestId: request.requestId,
      ...position,
    });
  }

  @Get('locations/:id')
  @ApiOperation({
    operationId: 'getLocation',
    summary: 'Name a known location in a language',
    description:
      'Resolves a stable location ID returned by search in the requested language, so a client can keep the names of a chosen place in every supported language without repeating the search.',
  })
  @ApiParam({
    name: 'id',
    schema: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    example: 2761369,
  })
  @ApiQuery({ name: 'language', required: true, enum: ['hu', 'en'] })
  @ApiOkResponse({
    type: GeocodingLookupResponseModel,
    description: 'A null location means the provider does not know the ID.',
    examples: {
      match: {
        summary: 'Localized location',
        value: {
          location: {
            id: 2761369,
            latitude: 48.20849,
            longitude: 16.37208,
            name: 'Bécs',
            country: 'Ausztria',
            countryCode: 'AT',
            administrativeAreas: ['Wien', 'Wien Stadt'],
            timezone: 'Europe/Vienna',
          },
          freshness: {
            retrievedAt: '2026-01-01T10:00:00.000Z',
            staleAt: '2026-01-02T10:00:00.000Z',
            isStale: false,
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiBadGatewayResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  lookup(
    @Param('id') id: string,
    @Query() query: unknown,
    @Req() request: Request & { requestId: string },
  ): Promise<GeocodingLookupResponse> {
    if (
      !LOCATION_ID.test(id) ||
      !isRecord(query) ||
      Object.keys(query).some((key) => key !== 'language')
    ) {
      throw new BadRequestException();
    }

    let lookup;

    try {
      lookup = validateGeocodingLookup({ id: Number(id), language: query.language });
    } catch (error) {
      if (error instanceof InvalidGeocodingRequestError) {
        throw new BadRequestException();
      }

      throw error;
    }

    return this.send<GeocodingLookupResponse>(geocodingPatterns.lookup, {
      requestId: request.requestId,
      ...lookup,
    });
  }

  /** Delegates over TCP within the gateway deadline and maps failures to public HTTP errors. */
  private send<T>(pattern: string, payload: object): Promise<T> {
    return firstValueFrom(
      defer(() => this.client.send<T>(pattern, payload)).pipe(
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

function isDecimal(value: unknown): value is string {
  return typeof value === 'string' && DECIMAL_DEGREES.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function geocodingFailure(error: unknown): HttpException {
  if (error instanceof TimeoutError) {
    return new HttpException({ code: 'SERVICE_TIMEOUT' }, 504, { cause: 'timeout' });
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

  return new HttpException({ code: 'SERVICE_UNAVAILABLE' }, 503, {
    cause: transportFailureCause(error),
  });
}
