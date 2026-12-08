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
  InvalidNamedaysRequestError,
  validateNamedaysRequest,
  type NamedaysResponse,
  type NamedaysTcpRequest,
} from '@weather-news/contracts';

@Controller('api/v1/calendar')
export class NamedaysController {
  constructor(@Inject('CALENDAR') private readonly client: ClientProxy) {}

  @Get('namedays')
  get(
    @Query() query: unknown,
    @Req() request: Request & { requestId: string },
  ): Promise<NamedaysResponse> {
    if (
      !isRecord(query) ||
      Object.keys(query).some((key) => !['date', 'countryCode'].includes(key))
    ) {
      throw new BadRequestException();
    }

    let input;

    try {
      input = validateNamedaysRequest(query);
    } catch (error) {
      if (error instanceof InvalidNamedaysRequestError) {
        throw new BadRequestException();
      }

      throw error;
    }

    const payload: NamedaysTcpRequest = { requestId: request.requestId, ...input };

    return firstValueFrom(
      defer(() =>
        this.client.send<NamedaysResponse, NamedaysTcpRequest>(calendarPatterns.namedays, payload),
      ).pipe(
        throwIfEmpty(),
        timeout(tcpTimeout()),
        catchError((error: unknown) =>
          throwError(() =>
            isRecord(error) && error.code === 'INVALID_NAMEDAYS_REQUEST'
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
