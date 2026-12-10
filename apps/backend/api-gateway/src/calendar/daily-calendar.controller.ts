import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  InternalServerErrorException,
  Query,
  Req,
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
import { catchError, defer, firstValueFrom, throwError, throwIfEmpty, timeout } from 'rxjs';

import { tcpTimeout } from '@weather-news/backend-common';
import {
  calendarPatterns,
  InvalidDailyCalendarRequestError,
  validateDailyCalendarRequest,
  type DailyCalendarResponse,
  type DailyCalendarTcpRequest,
} from '@weather-news/contracts';

import {
  DailyCalendarResponseModel,
  AvailableNamedaysSectionModel,
  AvailableDailyHolidaysModel,
  DailyUnsupportedModel,
  DailyUnavailableModel,
} from '../openapi/models/calendar.models';
import { ApiErrorModel } from '../openapi/models/common.models';
import { transportError } from '../transport-error';

@Controller('api/v1/calendar')
@ApiTags('Calendar')
@ApiExtraModels(
  ApiErrorModel,
  AvailableNamedaysSectionModel,
  AvailableDailyHolidaysModel,
  DailyUnsupportedModel,
  DailyUnavailableModel,
)
export class DailyCalendarController {
  constructor(@Inject('CALENDAR') private readonly client: ClientProxy) {}

  @Get('day')
  @ApiOperation({
    operationId: 'getDailyCalendar',
    summary: 'Get namedays and public holidays together',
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
    description:
      'The selected location’s country. It selects public holidays only; namedays are always the Hungarian namedays for the date.',
  })
  @ApiOkResponse({
    type: DailyCalendarResponseModel,
    description:
      'Namedays and holidays have independent available, unsupported, or unavailable outcomes.',
    example: {
      date: '2026-01-02',
      countryCode: 'HU',
      namedays: { status: 'available', primary: ['Example Name'], secondary: [] },
      holidays: {
        status: 'available',
        holidays: [],
        freshness: {
          retrievedAt: '2026-01-01T10:00:00.000Z',
          staleAt: '2026-01-02T10:00:00.000Z',
          isStale: false,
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
  ): Promise<DailyCalendarResponse> {
    if (
      !isRecord(query) ||
      Object.keys(query).some((key) => !['date', 'countryCode'].includes(key))
    ) {
      throw new BadRequestException();
    }

    let input;

    try {
      input = validateDailyCalendarRequest(query);
    } catch (error) {
      if (error instanceof InvalidDailyCalendarRequestError) {
        throw new BadRequestException();
      }

      throw error;
    }

    const payload: DailyCalendarTcpRequest = { requestId: request.requestId, ...input };

    return firstValueFrom(
      defer(() =>
        this.client.send<DailyCalendarResponse, DailyCalendarTcpRequest>(
          calendarPatterns.day,
          payload,
        ),
      ).pipe(
        throwIfEmpty(),
        timeout(tcpTimeout()),
        catchError((error: unknown) =>
          throwError(() =>
            isRecord(error) && error.code === 'INVALID_DAILY_CALENDAR_REQUEST'
              ? new BadRequestException()
              : isRecord(error) && error.code === 'INTERNAL_ERROR'
                ? new InternalServerErrorException()
                : transportError(error),
          ),
        ),
      ),
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
