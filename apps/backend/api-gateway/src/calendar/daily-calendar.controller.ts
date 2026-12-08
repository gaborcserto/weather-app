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

import { tcpTimeout } from '@weather-news/backend-common';
import {
  calendarPatterns,
  InvalidDailyCalendarRequestError,
  validateDailyCalendarRequest,
  type DailyCalendarResponse,
  type DailyCalendarTcpRequest,
} from '@weather-news/contracts';

@Controller('api/v1/calendar')
export class DailyCalendarController {
  constructor(@Inject('CALENDAR') private readonly client: ClientProxy) {}

  @Get('day')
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
