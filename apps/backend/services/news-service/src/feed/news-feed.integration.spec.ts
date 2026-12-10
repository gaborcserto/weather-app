import { describe, expect, it, vi } from 'vitest';

import { NewsFeedService } from './news-feed.service';
import { fixtureRegistry, useTransportFixture } from './transport/fixtures/transport-fixture';
import { NewsFeedClient } from './transport/news-feed.client';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
vi.mock('node:https', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:https')>()),
  request: vi.fn(),
}));
vi.mock('./transport/public-address', () => ({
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

    expect(result.articles).toHaveLength(1);
    expect(result.articles[0]).toMatchObject({ sourceId: 'test', url: 'https://feed.test/story' });
    expect(fixture.server.requests).toHaveLength(1);
    expect(fixture.server.serverNames).toEqual(['feed.test']);
  });

  it('fetches overlapping requests independently after a failed retrieval', async () => {
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response.writeHead(304).end();

        return;
      }

      response
        .writeHead(200, {
          'cache-control': 'max-age=60',
          etag: '"version"',
          'last-modified': 'Sun, 06 Dec 2026 12:00:00 GMT',
        })
        .end('<rss version="2.0"><channel/></rss>');
    });
    const sources = fixtureRegistry();
    const service = new NewsFeedService(sources, new NewsFeedClient(sources));

    await expect(service.retrieve('test')).rejects.toMatchObject({ code: 'HTTP_ERROR' });
    await Promise.all([service.retrieve('test'), service.retrieve('test')]);
    await service.retrieve('test');

    expect(fixture.server.requests).toHaveLength(4);
    for (const headers of fixture.server.requests) {
      expect(headers['if-none-match']).toBeUndefined();
      expect(headers['if-modified-since']).toBeUndefined();
    }
  });

  it('cancels an active retrieval and closes its socket on service shutdown', async () => {
    fixture.server.respond((response) => response.writeHead(200).write('x'));
    const closed = fixture.server.nextClosedConnection();
    const sources = fixtureRegistry();
    const service = new NewsFeedService(sources, new NewsFeedClient(sources));
    const cancelled = expect(service.retrieve('test')).rejects.toMatchObject({ code: 'CANCELLED' });

    try {
      await fixture.server.waitForRequests(1);
      service.onModuleDestroy();
      const [socket] = await Promise.all([closed, cancelled]);

      expect(socket.destroyed).toBe(true);
      await expect(service.retrieve('test')).rejects.toMatchObject({ code: 'CANCELLED' });
      expect(fixture.server.requests).toHaveLength(1);
    } finally {
      service.onModuleDestroy();
      await Promise.allSettled([closed, cancelled]);
    }
  });
});
