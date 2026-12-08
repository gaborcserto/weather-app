import { Controller, Logger, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { pingPatterns, type PingRequest, type PingResponse } from '@weather-news/contracts';

import { DailyCalendarController } from './daily-calendar/daily-calendar.controller';
import { DailyCalendarService } from './daily-calendar/daily-calendar.service';
import { HolidaysModule } from './holidays/holidays.module';
import { NamedaysModule } from './namedays/namedays.module';

@Controller()
export class AppController {
  @MessagePattern(pingPatterns.calendar)
  ping(@Payload() request: PingRequest): PingResponse {
    if (typeof request?.requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)) {
      Logger.log({ requestId: request.requestId, event: 'ping' }, 'calendar-service');
    }

    return { service: 'calendar' };
  }
}

@Module({
  imports: [NamedaysModule, HolidaysModule],
  controllers: [AppController, DailyCalendarController],
  providers: [DailyCalendarService],
})
export class AppModule {}
