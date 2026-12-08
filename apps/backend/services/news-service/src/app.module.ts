import { Controller, Logger, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { pingPatterns, type PingRequest, type PingResponse } from '@weather-news/contracts';

import { NewsAggregationService } from './aggregation/news-aggregation.service';
import { NewsFeedService } from './feed/news-feed.service';
import { NewsFeedClient } from './feed/transport/news-feed.client';
import { NewsController } from './news.controller';
import { NewsSourceRegistry } from './sources/news-source.registry';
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
  controllers: [AppController, NewsController],
  providers: [
    {
      provide: NewsFeedClient,
      useFactory: (registry: NewsSourceRegistry) => new NewsFeedClient(registry),
      inject: [NewsSourceRegistry],
    },
    NewsFeedService,
    NewsAggregationService,
  ],
})
export class AppModule {}
