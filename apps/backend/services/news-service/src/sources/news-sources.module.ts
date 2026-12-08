import { Module } from '@nestjs/common';

import { NewsSourceRegistry } from './news-source.registry';
import { configuredNewsSources } from './news-sources';

@Module({
  providers: [
    {
      provide: NewsSourceRegistry,
      useFactory: () => new NewsSourceRegistry(configuredNewsSources),
    },
  ],
  exports: [NewsSourceRegistry],
})
export class NewsSourcesModule {}
