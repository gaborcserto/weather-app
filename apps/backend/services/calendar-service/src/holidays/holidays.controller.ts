import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import {
  calendarPatterns,
  InvalidPublicHolidaysRequestError,
  type PublicHolidaysResponse,
} from '@weather-news/contracts';

import { HolidaysService } from './holidays.service';

@Controller()
export class HolidaysController {
  constructor(private readonly holidays: HolidaysService) {}

  @MessagePattern(calendarPatterns.holidays)
  async get(@Payload() request: unknown): Promise<PublicHolidaysResponse> {
    if (
      request &&
      typeof request === 'object' &&
      'requestId' in request &&
      typeof request.requestId === 'string' &&
      /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)
    ) {
      Logger.log({ requestId: request.requestId, event: 'holidays-request' }, 'calendar-service');
    }

    try {
      return await this.holidays.lookup(request);
    } catch (error) {
      if (error instanceof InvalidPublicHolidaysRequestError) {
        throw new RpcException({ code: 'INVALID_HOLIDAYS_REQUEST' });
      }

      throw error;
    }
  }
}
