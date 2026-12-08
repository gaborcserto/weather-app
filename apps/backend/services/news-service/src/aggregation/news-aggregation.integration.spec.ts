import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module';
import { NewsFeedClient } from '../feed/transport/news-feed.client';
import { NewsAggregationService } from './news-aggregation.service';

describe('production News aggregation', () => {
  it('resolves the provider and composes RSS, Atom and no-store retrieval', async () => {
    const get = jest.spyOn(NewsFeedClient.prototype, 'get').mockImplementation(async (id) => ({
      status: 200,
      headers: { 'cache-control': 'max-age=60' },
      body: Buffer.from(
        id === '444'
          ? '<rss version="2.0"><channel><item><title>RSS</title><link>https://example.com/rss</link></item></channel></rss>'
          : '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom</title><link href="https://example.com/atom"/></entry></feed>',
      ),
    }));
    try {
      const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
      try {
        expect(get).not.toHaveBeenCalled();
        const service = app.get(NewsAggregationService);
        const first = await service.aggregate({ sourceIds: ['444', 'dw-en'] });
        const second = await service.aggregate({ sourceIds: ['444', 'dw-en'] });

        expect(first.articles.map(({ sourceId, title }) => [sourceId, title])).toEqual([
          ['444', 'RSS'],
          ['dw-en', 'Atom'],
        ]);
        expect(first.sources.map(({ status }) => status)).toEqual(['available', 'available']);
        expect(second.articles).toEqual(first.articles);
        expect(get).toHaveBeenCalledTimes(4);
      } finally {
        await app.close();
      }
    } finally {
      get.mockRestore();
    }
  });
});
