import { Logger, Module } from '@nestjs/common';

import { NEWS_IMAGES_ENABLED, newsImagesEnabled } from './news-images.config';
import { NewsSourceRegistry } from './news-source.registry';
import { configuredNewsSources } from './news-sources';

@Module({
  providers: [
    {
      provide: NewsSourceRegistry,
      useFactory: () => new NewsSourceRegistry(configuredNewsSources),
    },
    {
      provide: NEWS_IMAGES_ENABLED,
      useFactory: () => {
        const enabled = newsImagesEnabled();

        Logger.log({ event: 'news-images', enabled }, 'news-service');

        return enabled;
      },
    },
  ],
  exports: [NewsSourceRegistry, NEWS_IMAGES_ENABLED],
})
export class NewsSourcesModule {}
