import { NewsFeedService } from './news-feed.service';
import { fixtureRegistry, useTransportFixture } from './transport/fixtures/transport-fixture';
import { NewsFeedClient } from './transport/news-feed.client';

jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));
jest.mock('node:https', () => ({
  ...jest.requireActual<typeof import('node:https')>('node:https'),
  request: jest.fn(),
}));
jest.mock('./transport/public-address', () => ({
  isPublicAddress: (address: string) => address === '127.0.0.1',
}));

describe('News feed retrieval and normalization', () => {
  const fixture = useTransportFixture();

  it.each([
    [
      'RSS',
      '<rss version="2.0"><channel><item><title>Example</title><link>https://feed.test/story</link></item></channel></rss>',
    ],
    [
      'Atom',
      '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Example</title><link href="https://feed.test/story"/></entry></feed>',
    ],
  ])('retrieves and normalizes %s through the pinned transport', async (_format, body) => {
    fixture.server.respond((response) => response.end(body));
    const sources = fixtureRegistry();
    const service = new NewsFeedService(sources, new NewsFeedClient(sources));

    const result = await service.retrieve('test');

    expect(result.source).toMatchObject({ id: 'test', name: 'Test' });
    expect(result.articles).toHaveLength(1);
    expect(result.articles[0]).toMatchObject({ sourceId: 'test', url: 'https://feed.test/story' });
    expect(fixture.server.requests).toHaveLength(1);
    expect(fixture.server.serverNames).toEqual(['feed.test']);
  });

  it.each([
    [
      'RSS',
      '<rss version="2.0"><channel><item><title>Example</title><link>https://feed.test/story</link></item></channel></rss>',
    ],
    [
      'Atom',
      '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Example</title><link href="https://feed.test/story"/></entry></feed>',
    ],
  ])('revalidates cached %s through the pinned HTTPS client', async (_format, body) => {
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response.writeHead(200, { 'cache-control': 'max-age=0', etag: '"version"' }).end(body);
      } else {
        response.writeHead(304, { 'cache-control': 'max-age=60' }).end();
      }
    });
    const sources = fixtureRegistry({ cachePolicy: 'revalidate' });
    const service = new NewsFeedService(sources, new NewsFeedClient(sources));

    try {
      const first = await service.retrieve('test');
      const refreshed = await service.retrieve('test');
      const hit = await service.retrieve('test');

      expect(first.articles).toHaveLength(1);
      expect(refreshed.articles).toEqual(first.articles);
      expect(hit.articles).toEqual(first.articles);
      expect(refreshed.freshness.retrievedAt).toBe(first.freshness.retrievedAt);
      expect(fixture.server.requests).toHaveLength(2);
      expect(fixture.server.requests[1]?.['if-none-match']).toBe('"version"');
    } finally {
      service.onModuleDestroy();
    }
  });

  it('revalidates using Last-Modified when no ETag is supplied', async () => {
    const modified = 'Sun, 06 Dec 2026 12:00:00 GMT';
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response
          .writeHead(200, { 'cache-control': 'max-age=0', 'last-modified': modified })
          .end('<rss version="2.0"><channel/></rss>');
      } else {
        response.writeHead(304, { 'cache-control': 'max-age=60' }).end();
      }
    });
    const sources = fixtureRegistry({ cachePolicy: 'revalidate' });
    const service = new NewsFeedService(sources, new NewsFeedClient(sources));

    try {
      expect((await service.retrieve('test')).articles).toEqual([]);
      expect((await service.retrieve('test')).articles).toEqual([]);
      expect(fixture.server.requests[1]?.['if-modified-since']).toBe(modified);
      expect(fixture.server.requests[1]?.['if-none-match']).toBeUndefined();
    } finally {
      service.onModuleDestroy();
    }
  });
});
