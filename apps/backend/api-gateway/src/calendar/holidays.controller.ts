import {
  BadRequestException,
  Controller,
  GatewayTimeoutException,
  Get,
  Inject,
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
  getSchemaPath,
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
  calendarPatterns,
  InvalidPublicHolidaysRequestError,
  validatePublicHolidaysRequest,
  type PublicHolidaysResponse,
  type PublicHolidaysTcpRequest,
} from '@weather-news/contracts';

import {
  AvailableHolidaysModel,
  UnsupportedHolidaysModel,
  UnavailableHolidaysModel,
} from '../openapi/models/calendar.models';
import { ApiErrorModel } from '../openapi/models/common.models';

@Controller('api/v1/calendar')
@ApiTags('Calendar')
@ApiExtraModels(
  ApiErrorModel,
  AvailableHolidaysModel,
  UnsupportedHolidaysModel,
  UnavailableHolidaysModel,
)
export class HolidaysController {
  constructor(@Inject('CALENDAR') private readonly client: ClientProxy) {}

  @Get('holidays')
  @ApiOperation({
    operationId: 'getPublicHolidays',
    summary: 'Get national public holidays for a country and calendar date',
  })
  @ApiQuery({
    name: 'date',
    required: true,
    format: 'date',
    example: '2026-12-08',
    description: 'The selected location’s Gregorian local calendar date in YYYY-MM-DD form.',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    minLength: 2,
    maxLength: 2,
    pattern: '^[A-Z]{2}$',
    example: 'HU',
  })
  @ApiOkResponse({
    description:
      'The result can be available, unsupported, or unavailable; no national holiday is a successful empty list.',
    content: {
      'application/json': {
        schema: {
          oneOf: [
            { $ref: getSchemaPath(AvailableHolidaysModel) },
            { $ref: getSchemaPath(UnsupportedHolidaysModel) },
            { $ref: getSchemaPath(UnavailableHolidaysModel) },
          ],
          discriminator: {
            propertyName: 'status',
            mapping: {
              available: getSchemaPath(AvailableHolidaysModel),
              unsupported: getSchemaPath(UnsupportedHolidaysModel),
              unavailable: getSchemaPath(UnavailableHolidaysModel),
            },
          },
        },
        examples: {
          available: {
            summary: 'Available with no holidays',
            value: {
              date: '2026-01-02',
              countryCode: 'HU',
              status: 'available',
              holidays: [],
              freshness: {
                retrievedAt: '2026-01-01T10:00:00.000Z',
                staleAt: '2026-01-02T10:00:00.000Z',
                isStale: false,
              },
            },
          },
          unsupported: {
            summary: 'Unsupported country',
            value: { date: '2026-01-02', countryCode: 'ZZ', status: 'unsupported' },
          },
          unavailable: {
            summary: 'Provider unavailable',
            value: {
              date: '2026-01-02',
              countryCode: 'HU',
              status: 'unavailable',
              reason: 'PROVIDER_UNAVAILABLE',
            },
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  get(
    @Query() query: unknown,
    @Req() request: Request & { requestId: string },
  ): Promise<PublicHolidaysResponse> {
    if (
      !isRecord(query) ||
      Object.keys(query).some((key) => !['date', 'countryCode'].includes(key))
    ) {
      throw new BadRequestException();
    }

    let input;

    try {
      input = validatePublicHolidaysRequest(query);
    } catch (error) {
      if (error instanceof InvalidPublicHolidaysRequestError) {
        throw new BadRequestException();
      }

      throw error;
    }

    const payload: PublicHolidaysTcpRequest = { requestId: request.requestId, ...input };

    return firstValueFrom(
      defer(() =>
        this.client.send<PublicHolidaysResponse, PublicHolidaysTcpRequest>(
          calendarPatterns.holidays,
          payload,
        ),
      ).pipe(
        throwIfEmpty(),
        timeout(tcpTimeout()),
        catchError((error: unknown) =>
          throwError(() =>
            isRecord(error) && error.code === 'INVALID_HOLIDAYS_REQUEST'
              ? new BadRequestException()
              : error instanceof TimeoutError
                ? new GatewayTimeoutException()
                : new ServiceUnavailableException(),
          ),
        ),
      ),
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
