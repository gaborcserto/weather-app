import { NewsSourceRegistry } from '../../sources/news-source.registry';
import type { NewsSourceDefinition } from '../../sources/news-sources';
import { FeedRequestError, NewsFeedClient, type FeedResponse } from '../transport/news-feed.client';
import { NewsFeedCache } from './news-feed-cache';

const source: NewsSourceDefinition = {
  id: 'test',
  name: 'Test',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://feed.test/',
  enabled: true,
  cachePolicy: 'revalidate',
  staleIfErrorMs: 30_000,
};
const xml =
  '<rss version="2.0"><channel><item><title>One</title><link>https://feed.test/one</link></item></channel></rss>';
const validator = Object.freeze({});

function response(headers: Record<string, string>, body = xml): FeedResponse {
  return { status: 200, body: Buffer.from(body), headers, validator };
}

describe('NewsFeedCache', () => {
  let now: number;
  let client: NewsFeedClient;
  let cache: NewsFeedCache;

  beforeEach(() => {
    now = Date.parse('2026-01-01T00:00:00Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    client = new NewsFeedClient(new NewsSourceRegistry([source]));
    cache = new NewsFeedCache(client);
  });

  afterEach(() => {
    cache.shutdown();
    jest.restoreAllMocks();
  });

  it('stores a frozen snapshot, hits while fresh and revalidates at the boundary', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=10' }));
    get.mockResolvedValueOnce({ status: 304, body: new Uint8Array(), headers: {} });

    const first = await cache.retrieve(source);
    now += 9_999;
    const hit = await cache.retrieve(source);

    expect(get).toHaveBeenCalledTimes(1);
    expect(Object.isFrozen(hit.articles)).toBe(true);
    expect(Object.isFrozen(hit.articles[0])).toBe(true);
    expect(hit.freshness).toEqual(first.freshness);
    expect(first.cacheStatus).toBe('retrieved');
    expect(hit.cacheStatus).toBe('cached');

    now++;
    const refreshed = await cache.retrieve(source);

    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[1]?.[2]).toBe(validator);
    expect(refreshed.articles).toEqual(first.articles);
    expect(refreshed.cacheStatus).toBe('revalidated');
    expect(refreshed.freshness.retrievedAt).toBe(first.freshness.retrievedAt);
    expect(refreshed.freshness.staleAt).toBe(new Date(now + 10_000).toISOString());
  });

  it('keeps valid empty feeds and independent source keys', async () => {
    const get = jest
      .spyOn(client, 'get')
      .mockResolvedValue(
        response({ 'cache-control': 'max-age=60' }, '<rss version="2.0"><channel/></rss>'),
      );

    expect((await cache.retrieve(source)).articles).toEqual([]);
    expect((await cache.retrieve({ ...source, id: 'other' })).articles).toEqual([]);
    expect((await cache.retrieve(source)).articles).toEqual([]);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it.each(['no-store', 'private', 'max-age=10, max-age=20'])(
    'does not retain %s',
    async (control) => {
      const get = jest
        .spyOn(client, 'get')
        .mockResolvedValue(response({ 'cache-control': control }));

      await cache.retrieve(source);
      await cache.retrieve(source);

      expect(get).toHaveBeenCalledTimes(2);
    },
  );

  it('requires revalidation for no-cache and replaces a snapshot on 200', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'no-cache' }));
    get.mockResolvedValueOnce(
      response({ 'cache-control': 'max-age=10' }, xml.replace('One', 'Two')),
    );

    await cache.retrieve(source);
    const updated = await cache.retrieve(source);

    expect(get).toHaveBeenCalledTimes(2);
    expect(updated.articles[0]?.title).toBe('Two');
  });

  it('serves explicitly permitted stale content only for timeout within its bound', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=10, stale-if-error=30' }));
    get.mockRejectedValue(new FeedRequestError('TIMEOUT'));

    const first = await cache.retrieve(source);
    now += 10_000;
    const stale = await cache.retrieve(source);

    expect(stale.freshness).toEqual({ ...first.freshness, isStale: true });
    expect(stale.cacheStatus).toBe('stale');

    now += 30_000;
    await expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('does not serve stale content without source permission or after security failure', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=1, stale-if-error=30' }));
    get.mockRejectedValueOnce(new FeedRequestError('INVALID_DESTINATION'));
    await cache.retrieve(source);
    now += 1000;

    await expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'INVALID_DESTINATION' });

    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=1, stale-if-error=30' }));
    get.mockRejectedValueOnce(new FeedRequestError('TIMEOUT'));
    await cache.retrieve({ ...source, staleIfErrorMs: undefined });
    now += 1000;

    await expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('shares a cacheable request without allowing one caller to cancel another', async () => {
    let release: (value: FeedResponse) => void = () => {};
    const get = jest.spyOn(client, 'get').mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const controller = new AbortController();

    const cancelled = expect(cache.retrieve(source, controller.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    });
    const other = cache.retrieve(source);
    controller.abort();
    await cancelled;
    release(response({ 'cache-control': 'max-age=30' }));

    expect((await other).articles).toHaveLength(1);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('returns independent result objects for coalesced callers', async () => {
    let release: (value: FeedResponse) => void = () => {};
    jest.spyOn(client, 'get').mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const first = cache.retrieve(source);
    const second = cache.retrieve(source);
    release(response({ 'cache-control': 'max-age=30' }));
    const [left, right] = await Promise.all([first, second]);

    expect(left).not.toBe(right);
    expect(left.articles).toBe(right.articles);
    expect(Object.isFrozen(right.articles)).toBe(true);
  });

  it('does not share a response that arrives with no-store', async () => {
    let release: (value: FeedResponse) => void = () => {};
    const get = jest.spyOn(client, 'get');
    get.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    get.mockResolvedValueOnce(response({ 'cache-control': 'no-store' }));

    const first = cache.retrieve(source);
    const second = cache.retrieve(source);
    release(response({ 'cache-control': 'no-store' }));
    await Promise.all([first, second]);

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('does not reuse a concurrently received no-cache response for another caller', async () => {
    let release: (value: FeedResponse) => void = () => {};
    const get = jest.spyOn(client, 'get');
    get.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    get.mockResolvedValueOnce(response({ 'cache-control': 'no-cache' }));

    const first = cache.retrieve(source);
    const second = cache.retrieve(source);
    release(response({ 'cache-control': 'no-cache' }));
    await Promise.all([first, second]);

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('does not coalesce source no-store requests and recovers after failure', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockRejectedValueOnce(new FeedRequestError('TIMEOUT'));
    get.mockResolvedValue(response({ 'cache-control': 'max-age=30' }));
    const uncached = { ...source, cachePolicy: 'no-store' as const, staleIfErrorMs: undefined };

    await expect(cache.retrieve(uncached)).rejects.toMatchObject({ code: 'TIMEOUT' });
    await Promise.all([cache.retrieve(uncached), cache.retrieve(uncached)]);

    expect(get).toHaveBeenCalledTimes(3);
  });

  it('retries unconditionally after stale fallback and accepts a later successful response', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=1, stale-if-error=30' }));
    get.mockRejectedValueOnce(new FeedRequestError('TIMEOUT'));
    get.mockResolvedValueOnce(
      response({ 'cache-control': 'max-age=30' }, xml.replace('One', 'Recovered')),
    );

    await cache.retrieve(source);
    now += 1_000;
    expect((await cache.retrieve(source)).freshness.isStale).toBe(true);

    const recovered = await cache.retrieve(source);

    expect(get.mock.calls[2]?.[2]).toBeUndefined();
    expect(recovered.articles[0]?.title).toBe('Recovered');
    expect(recovered.freshness.isStale).toBe(false);
  });

  it('invalidates an old snapshot when a 304 forbids retention', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=0' }));
    get.mockResolvedValueOnce({
      status: 304,
      body: new Uint8Array(),
      headers: { 'cache-control': 'no-store' },
    });
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=30' }));

    await cache.retrieve(source);
    await expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await cache.retrieve(source);

    expect(get.mock.calls[2]?.[2]).toBeUndefined();
  });

  it('rejects 304 without a retained representation', async () => {
    jest
      .spyOn(client, 'get')
      .mockResolvedValue({ status: 304, body: new Uint8Array(), headers: {} });

    await expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('does not reuse a redirected response as a cached source representation', async () => {
    const get = jest.spyOn(client, 'get').mockResolvedValue({
      ...response({ 'cache-control': 'max-age=60' }),
      redirected: true,
    });

    await cache.retrieve(source);
    await cache.retrieve(source);

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('bounds retained source snapshots and evicts the least recently used', async () => {
    const get = jest
      .spyOn(client, 'get')
      .mockResolvedValue(response({ 'cache-control': 'max-age=60' }));

    for (let index = 0; index < 33; index++) {
      await cache.retrieve({ ...source, id: `test-${index}` });
    }

    await cache.retrieve({ ...source, id: 'test-0' });

    expect(get).toHaveBeenCalledTimes(34);
  });

  it('rejects stale permissions outside bounded revalidation policies', () => {
    expect(() => new NewsSourceRegistry([{ ...source, staleIfErrorMs: 3_600_001 }])).toThrow();
    expect(() => new NewsSourceRegistry([{ ...source, staleIfErrorMs: -1 }])).toThrow();
    expect(() => new NewsSourceRegistry([{ ...source, cachePolicy: 'no-store' }])).toThrow();
  });

  it('invalidates an old snapshot after a malformed refreshed feed', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=0' }));
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=30' }, '<broken/>'));
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=30' }));

    await cache.retrieve(source);
    await expect(cache.retrieve(source)).rejects.toThrow();
    await cache.retrieve(source);

    expect(get.mock.calls[2]?.[2]).toBeUndefined();
  });

  it('cancels owned in-flight work during shutdown', async () => {
    jest.spyOn(client, 'get').mockImplementation(
      (_id, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new FeedRequestError('CANCELLED')), {
            once: true,
          });
        }),
    );

    const pending = expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'CANCELLED' });
    cache.shutdown();
    await pending;

    await expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'CANCELLED' });
  });

  it('updates validator and age metadata on successful revalidation', async () => {
    const updatedValidator = Object.freeze({});
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'no-cache' }));
    get.mockResolvedValueOnce({
      status: 304,
      body: new Uint8Array(),
      headers: { 'cache-control': 'max-age=20', age: '5' },
      validator: updatedValidator,
    });
    get.mockResolvedValueOnce({ status: 304, body: new Uint8Array(), headers: {} });

    const initial = await cache.retrieve(source);
    const revalidated = await cache.retrieve(source);

    expect(revalidated.freshness.retrievedAt).toBe(initial.freshness.retrievedAt);
    expect(revalidated.freshness.staleAt).toBe(new Date(now + 15_000).toISOString());

    now += 15_000;
    await cache.retrieve(source);

    expect(get.mock.calls[2]?.[2]).toBe(updatedValidator);
  });

  it('removes a cacheable snapshot after a no-store replacement', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=0' }));
    get.mockResolvedValueOnce(response({ 'cache-control': 'no-store' }));
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=60' }));

    await cache.retrieve(source);
    await cache.retrieve(source);
    await cache.retrieve(source);

    expect(get.mock.calls[2]?.[2]).toBeUndefined();
  });

  it('does not reuse an old validator after a replacement without one', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=0' }));
    get.mockResolvedValueOnce({
      status: 200,
      body: Buffer.from(xml),
      headers: { 'cache-control': 'max-age=0' },
    });
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=30' }));

    await cache.retrieve(source);
    await cache.retrieve(source);
    await cache.retrieve(source);

    expect(get.mock.calls[2]?.[2]).toBeUndefined();
  });

  it('forgets expired validators after bounded retention', async () => {
    const get = jest
      .spyOn(client, 'get')
      .mockResolvedValue(response({ 'cache-control': 'max-age=1' }));

    await cache.retrieve(source);
    now += 3_601_000;
    await cache.retrieve(source);

    expect(get.mock.calls[1]?.[2]).toBeUndefined();
  });

  it('releases a failed shared operation and allows a later retrieval', async () => {
    let reject: (error: Error) => void = () => {};
    const get = jest.spyOn(client, 'get');
    get.mockReturnValueOnce(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    );
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=30' }));

    const first = expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    const second = expect(cache.retrieve(source)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    reject(new FeedRequestError('UNAVAILABLE'));
    await Promise.all([first, second]);

    expect((await cache.retrieve(source)).articles).toHaveLength(1);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('does not coalesce requests for different sources', async () => {
    let release: (value: FeedResponse) => void = () => {};
    const get = jest.spyOn(client, 'get');
    get.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    get.mockResolvedValueOnce(response({ 'cache-control': 'max-age=30' }));

    const first = cache.retrieve(source);
    const second = cache.retrieve({ ...source, id: 'other' });
    expect((await second).articles).toHaveLength(1);
    release(response({ 'cache-control': 'max-age=30' }));
    await first;

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('bounds distinct in-flight sources and recovers after they finish', async () => {
    let release: (value: FeedResponse) => void = () => {};
    const pending = new Promise<FeedResponse>((resolve) => {
      release = resolve;
    });
    const get = jest.spyOn(client, 'get').mockReturnValue(pending);
    const operations = Array.from({ length: 32 }, (_, index) =>
      cache.retrieve({ ...source, id: `pending-${index}` }),
    );

    try {
      await expect(cache.retrieve({ ...source, id: 'overflow' })).rejects.toMatchObject({
        code: 'CAPACITY',
      });
    } finally {
      release(response({ 'cache-control': 'max-age=30' }));
      await Promise.all(operations);
    }

    await cache.retrieve({ ...source, id: 'overflow' });
    expect(get).toHaveBeenCalledTimes(33);
  });
});
