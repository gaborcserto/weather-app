import { NewsFeedService } from '../feed/news-feed.service';
import { fixtureRegistry, useTransportFixture } from '../feed/transport/fixtures/transport-fixture';
import { NewsFeedClient } from '../feed/transport/news-feed.client';
import { NewsAggregationService } from './news-aggregation.service';

jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));
jest.mock('node:https', () => ({
  ...jest.requireActual<typeof import('node:https')>('node:https'),
  request: jest.fn(),
}));
jest.mock('../feed/transport/public-address', () => ({
  isPublicAddress: (address: string) => address === '127.0.0.1',
}));

describe('aggregation through the cache and transport', () => {
  const fixture = useTransportFixture();

  it('revalidates a synthetic source and preserves retrieval freshness', async () => {
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response
          .writeHead(200, { 'cache-control': 'max-age=0', etag: '"v1"' })
          .end(
            '<rss version="2.0"><channel><item><title>Test</title><link>https://feed.test/story</link></item></channel></rss>',
          );
      } else {
        response.writeHead(304, { 'cache-control': 'max-age=60' }).end();
      }
    });
    const registry = fixtureRegistry({ cachePolicy: 'revalidate' });
    const feeds = new NewsFeedService(registry, new NewsFeedClient(registry));
    const service = new NewsAggregationService(registry, feeds);
    try {
      const first = await service.aggregate({ sourceIds: ['test'] });
      const second = await service.aggregate({ sourceIds: ['test'] });
      const third = await service.aggregate({ sourceIds: ['test'] });

      expect(second.articles).toEqual(first.articles);
      expect(third.articles).toEqual(first.articles);
      expect(first.sources[0]).toMatchObject({ status: 'available' });
      expect(second.sources[0]).toMatchObject({ status: 'available' });
      if (first.sources[0]?.status !== 'available' || second.sources[0]?.status !== 'available') {
        throw new Error('Expected available sources');
      }
      expect(second.sources[0].freshness.retrievedAt).toBe(first.sources[0].freshness.retrievedAt);
      expect(fixture.server.requests).toHaveLength(2);
      expect(fixture.server.requests[1]?.['if-none-match']).toBe('"v1"');
    } finally {
      feeds.onModuleDestroy();
    }
  });
});
