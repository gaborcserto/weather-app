import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import {
  calendarPatterns,
  InvalidNamedaysRequestError,
  validateNamedaysRequest,
  type NamedaysResponse,
} from '@weather-news/contracts';

import { NamedaysService } from './namedays.service';

@Controller()
export class NamedaysController {
  constructor(private readonly namedays: NamedaysService) {}

  @MessagePattern(calendarPatterns.namedays)
  get(@Payload() request: unknown): NamedaysResponse {
    if (
      request &&
      typeof request === 'object' &&
      'requestId' in request &&
      typeof request.requestId === 'string' &&
      /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)
    ) {
      Logger.log({ requestId: request.requestId, event: 'namedays-request' }, 'calendar-service');
    }

    try {
      const { date, countryCode } = validateNamedaysRequest(request);
      const result = this.namedays.getNamedays(date, countryCode);

      return result === null
        ? { date, countryCode, supported: false }
        : { date, countryCode, supported: true, ...result };
    } catch (error) {
      if (error instanceof InvalidNamedaysRequestError) {
        throw new RpcException({ code: 'INVALID_NAMEDAYS_REQUEST' });
      }

      throw error;
    }
  }
}
