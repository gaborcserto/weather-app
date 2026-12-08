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

@Controller('api/v1/calendar')
export class HolidaysController {
  constructor(@Inject('CALENDAR') private readonly client: ClientProxy) {}

  @Get('holidays')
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
