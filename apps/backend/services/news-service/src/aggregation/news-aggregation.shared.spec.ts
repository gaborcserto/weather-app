import { NewsFeedService } from '../feed/news-feed.service';
import {
  FeedRequestError,
  NewsFeedClient,
  type FeedResponse,
} from '../feed/transport/news-feed.client';
import { NewsSourceRegistry } from '../sources/news-source.registry';
import { NewsAggregationService } from './news-aggregation.service';

const registry = new NewsSourceRegistry([
  {
    id: 'one',
    name: 'One',
    language: 'en',
    category: null,
    region: 'global',
    feedUrl: 'https://one.test/feed',
    enabled: true,
    cachePolicy: 'revalidate',
    staleIfErrorMs: 30000,
  },
  {
    id: 'two',
    name: 'Two',
    language: 'en',
    category: null,
    region: 'global',
    feedUrl: 'https://two.test/feed',
    enabled: true,
    cachePolicy: 'no-store',
  },
  ...['three', 'four'].map((id) => ({
    id,
    name: id,
    language: 'en',
    category: null,
    region: 'global' as const,
    feedUrl: `https://${id}.test/feed`,
    enabled: true,
    cachePolicy: 'revalidate' as const,
  })),
]);
const response: FeedResponse = {
  status: 200,
  headers: { 'cache-control': 'max-age=1, stale-if-error=30' },
  body: Buffer.from(
    '<rss version="2.0"><channel><item><title>One</title><link>https://one.test/story</link></item></channel></rss>',
  ),
};

describe('aggregation with cacheable feeds', () => {
  let client: NewsFeedClient;
  let feeds: NewsFeedService;
  let service: NewsAggregationService;

  beforeEach(() => {
    client = new NewsFeedClient(registry);
    feeds = new NewsFeedService(registry, client);
    service = new NewsAggregationService(registry, feeds);
  });
  afterEach(() => {
    feeds.onModuleDestroy();
    jest.restoreAllMocks();
  });

  it('keeps shared retrieval alive when one aggregate caller cancels', async () => {
    let release: (value: FeedResponse) => void = () => {};
    const get = jest.spyOn(client, 'get').mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const controller = new AbortController();
    const cancelled = service.aggregate({ sourceIds: ['one'] }, controller.signal);
    const other = service.aggregate({ sourceIds: ['one'] });
    controller.abort(new Error('cancelled'));
    await expect(cancelled).rejects.toThrow('cancelled');
    release(response);
    await expect(other).resolves.toMatchObject({
      articles: [{ title: 'One' }],
      sources: [{ status: 'available' }],
    });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('keeps stale, failed, cached and revalidated outcomes distinct in one response', async () => {
    let now = Date.parse('2025-01-01T00:00:00.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    feeds.onModuleDestroy();
    feeds = new NewsFeedService(registry, client);
    service = new NewsAggregationService(registry, feeds);
    const emptyBody = Buffer.from('<rss version="2.0"><channel/></rss>');
    const get = jest.spyOn(client, 'get').mockImplementation(async (id) => {
      if (id === 'one') {
        return response;
      }

      return {
        status: 200,
        headers: { 'cache-control': id === 'three' ? 'max-age=60' : 'max-age=0' },
        body: emptyBody,
        validator: {},
      };
    });
    const first = await service.aggregate({ sourceIds: ['one', 'three', 'four'] });
    now += 1000;
    get.mockImplementation(async (id, _signal, validator) => {
      if (id === 'four' && validator) {
        return { status: 304, body: new Uint8Array(), headers: { 'cache-control': 'max-age=60' } };
      }
      throw new FeedRequestError(id === 'one' ? 'TIMEOUT' : 'HTTP_ERROR');
    });
    const result = await service.aggregate({ sourceIds: ['one', 'two', 'three', 'four'] });

    expect(result.articles).toEqual(first.articles);
    expect(result.sources[0]).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(result.sources[1]).toEqual({
      sourceId: 'two',
      status: 'unavailable',
      reason: 'provider_error',
    });
    if (first.sources[0]?.status !== 'available' || result.sources[0]?.status !== 'available') {
      throw new Error('Expected available source');
    }
    expect(result.sources[0].freshness.retrievedAt).toBe(first.sources[0].freshness.retrievedAt);
    expect(result.sources[2]).toEqual(first.sources[1]);
    expect(result.sources[3]).toEqual({
      sourceId: 'four',
      status: 'available',
      freshness: {
        retrievedAt: new Date(now - 1000).toISOString(),
        staleAt: new Date(now + 60000).toISOString(),
        isStale: false,
      },
    });
    expect(get.mock.calls.filter(([id]) => id === 'three')).toHaveLength(1);
  });
});
