import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import {
  calendarPatterns,
  InvalidDailyCalendarRequestError,
  type DailyCalendarResponse,
} from '@weather-news/contracts';

import { DailyCalendarService } from './daily-calendar.service';

@Controller()
export class DailyCalendarController {
  constructor(private readonly calendar: DailyCalendarService) {}

  @MessagePattern(calendarPatterns.day)
  async get(@Payload() request: unknown): Promise<DailyCalendarResponse> {
    if (
      request &&
      typeof request === 'object' &&
      'requestId' in request &&
      typeof request.requestId === 'string' &&
      /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)
    ) {
      Logger.log(
        { requestId: request.requestId, event: 'daily-calendar-request' },
        'calendar-service',
      );
    }

    try {
      return await this.calendar.lookup(request);
    } catch (error) {
      if (error instanceof InvalidDailyCalendarRequestError) {
        throw new RpcException({ code: 'INVALID_DAILY_CALENDAR_REQUEST' });
      }

      throw new RpcException({ code: 'INTERNAL_ERROR' });
    }
  }
}
