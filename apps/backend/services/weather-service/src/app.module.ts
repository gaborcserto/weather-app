import { Controller, Logger, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { pingPatterns, type PingRequest, type PingResponse } from '@weather-news/contracts';
import { OpenMeteoClient } from './open-meteo.client';

@Controller()
export class AppController {
  @MessagePattern(pingPatterns.weather)
  ping(@Payload() request: PingRequest): PingResponse {
    if (typeof request?.requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)) {
      Logger.log({ requestId: request.requestId, event: 'ping' }, 'weather-service');
    }

    return { service: 'weather' };
  }
}

@Module({
  controllers: [AppController],
  providers: [OpenMeteoClient],
  exports: [OpenMeteoClient],
})
export class AppModule {}
