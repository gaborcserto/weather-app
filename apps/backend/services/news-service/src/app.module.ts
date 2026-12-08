import { Controller, Logger, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { pingPatterns, type PingRequest, type PingResponse } from '@weather-news/contracts';

import { NewsSourcesModule } from './sources/news-sources.module';

@Controller()
export class AppController {
  @MessagePattern(pingPatterns.news)
  ping(@Payload() request: PingRequest): PingResponse {
    if (typeof request?.requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)) {
      Logger.log({ requestId: request.requestId, event: 'ping' }, 'news-service');
    }

    return { service: 'news' };
  }
}

@Module({
  imports: [NewsSourcesModule],
  controllers: [AppController],
})
export class AppModule {}
