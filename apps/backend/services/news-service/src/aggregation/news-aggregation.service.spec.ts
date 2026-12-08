import { NewsFeedService } from '../feed/news-feed.service';
import { FeedRequestError, NewsFeedClient } from '../feed/transport/news-feed.client';
import { NewsSourceRegistry } from '../sources/news-source.registry';
import { configuredNewsSources } from '../sources/news-sources';
import { NewsAggregationService } from './news-aggregation.service';

describe('NewsAggregationService', () => {
  const registry = new NewsSourceRegistry(configuredNewsSources);
  let feeds: NewsFeedService;
  let service: NewsAggregationService;

  beforeEach(() => {
    feeds = new NewsFeedService(registry, new NewsFeedClient(registry));
    service = new NewsAggregationService(registry, feeds);
  });

  afterEach(() => {
    feeds.onModuleDestroy();
    jest.restoreAllMocks();
  });

  it('validates the entire selection before retrieving anything', async () => {
    const retrieve = jest.spyOn(feeds, 'retrieve');
    for (const request of [
      {},
      { sourceIds: ['444', 'missing'] },
      { sourceIds: ['444', '444'] },
      { sourceIds: ['disabled-source'] },
      { sourceIds: ['BAD'] },
      { sourceIds: Array.from({ length: 11 }, (_, i) => 'source-' + i) },
      { sourceIds: [], limit: 1 },
    ]) {
      await expect(service.aggregate(request)).rejects.toThrow();
    }
    expect(retrieve).not.toHaveBeenCalled();
    await expect(service.aggregate({ sourceIds: [] })).resolves.toEqual({
      articles: [],
      sources: [],
    });
  });

  it('returns an empty successful feed alongside a safe failure', async () => {
    const freshness = {
      retrievedAt: '2025-01-01T00:00:00.000Z',
      staleAt: '2025-01-01T00:01:00.000Z',
      isStale: false,
    };
    jest.spyOn(feeds, 'retrieve').mockImplementation(async (id) => {
      if (id === 'dw-en') {
        throw new FeedRequestError('TIMEOUT');
      }

      return {
        source: { id: '444', name: '444', language: 'hu', category: null, region: 'domestic' },
        articles: [],
        headers: {},
        freshness,
        cacheStatus: 'retrieved',
      };
    });
    await expect(service.aggregate({ sourceIds: ['444', 'dw-en'] })).resolves.toEqual({
      articles: [],
      sources: [
        { sourceId: '444', status: 'available', freshness },
        { sourceId: 'dw-en', status: 'unavailable', reason: 'timeout' },
      ],
    });
  });

  it.each(['caller', 'deadline'] as const)(
    'stops queued sources on %s cancellation',
    async (cause) => {
      const definitions = Array.from({ length: 10 }, (_, index) => ({
        id: `test-${index}`,
        name: 'Test',
        language: 'en',
        category: null,
        region: 'global' as const,
        feedUrl: 'https://example.com/feed',
        enabled: true,
        cachePolicy: 'no-store' as const,
      }));
      const localRegistry = new NewsSourceRegistry(definitions);
      const localFeeds = new NewsFeedService(localRegistry, new NewsFeedClient(localRegistry));
      const localService = new NewsAggregationService(localRegistry, localFeeds);
      const controller = new AbortController();
      const retrieve = jest.spyOn(localFeeds, 'retrieve').mockImplementation(
        (_id, signal) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(new FeedRequestError('CANCELLED')), {
              once: true,
            });
          }),
      );
      jest.useFakeTimers();
      try {
        const sourceIds = definitions.map(({ id }) => id);
        const pending = localService.aggregate({ sourceIds }, controller.signal);
        expect(retrieve).toHaveBeenCalledTimes(4);
        if (cause === 'caller') {
          controller.abort(new Error('caller cancelled'));
          await expect(pending).rejects.toThrow('caller cancelled');
        } else {
          await jest.advanceTimersByTimeAsync(9000);
          await expect(pending).resolves.toEqual({
            articles: [],
            sources: sourceIds.map((sourceId) => ({
              sourceId,
              status: 'unavailable',
              reason: 'timeout',
            })),
          });
        }
        expect(retrieve).toHaveBeenCalledTimes(4);
        expect(jest.getTimerCount()).toBe(0);
      } finally {
        localFeeds.onModuleDestroy();
        jest.useRealTimers();
      }
    },
  );

  it('times out unfinished sources at the deadline', async () => {
    jest.useFakeTimers();
    try {
      const retrieve = jest.spyOn(feeds, 'retrieve').mockImplementation(
        (_id, signal) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(new FeedRequestError('CANCELLED')), {
              once: true,
            });
          }),
      );
      const pending = service.aggregate({ sourceIds: ['444', 'dw-en'] });
      await jest.advanceTimersByTimeAsync(9000);
      await expect(pending).resolves.toEqual({
        articles: [],
        sources: [
          { sourceId: '444', status: 'unavailable', reason: 'timeout' },
          { sourceId: 'dw-en', status: 'unavailable', reason: 'timeout' },
        ],
      });
      expect(retrieve).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
  it('retains a completed feed when a sibling reaches the aggregate deadline', async () => {
    jest.useFakeTimers();
    try {
      const freshness = {
        retrievedAt: '2025-01-01T00:00:00.000Z',
        staleAt: '2025-01-01T00:00:00.000Z',
        isStale: false,
      };
      jest.spyOn(feeds, 'retrieve').mockImplementation((id, signal) => {
        if (id === '444') {
          return Promise.resolve({
            source: { id, name: id, language: 'hu', category: null, region: 'domestic' },
            articles: [
              {
                id: 'a',
                sourceId: id,
                title: 'A',
                url: 'https://example.com/a',
                publishedAt: null,
              },
            ],
            headers: {},
            freshness,
            cacheStatus: 'retrieved',
          });
        }

        return new Promise((_resolve, reject) =>
          signal?.addEventListener('abort', () => reject(new Error('private upstream details')), {
            once: true,
          }),
        );
      });
      const pending = service.aggregate({ sourceIds: ['444', 'dw-en'] });
      await jest.advanceTimersByTimeAsync(9000);
      await expect(pending).resolves.toMatchObject({
        articles: [{ title: 'A' }],
        sources: [
          { sourceId: '444', status: 'available', freshness },
          { sourceId: 'dw-en', status: 'unavailable', reason: 'timeout' },
        ],
      });
    } finally {
      jest.useRealTimers();
    }
  });
  it('does not report a late completion as available after the deadline', async () => {
    jest.useFakeTimers();
    try {
      let release: (() => void) | undefined;
      jest.spyOn(feeds, 'retrieve').mockImplementation(
        () =>
          new Promise((resolve) => {
            release = () =>
              resolve({
                source: {
                  id: '444',
                  name: '444',
                  language: 'hu',
                  category: null,
                  region: 'domestic',
                },
                articles: [],
                headers: {},
                freshness: {
                  retrievedAt: '2025-01-01T00:00:00.000Z',
                  staleAt: '2025-01-01T00:00:00.000Z',
                  isStale: false,
                },
                cacheStatus: 'retrieved',
              });
          }),
      );
      const pending = service.aggregate({ sourceIds: ['444'] });
      await jest.advanceTimersByTimeAsync(9000);
      release?.();
      await expect(pending).resolves.toEqual({
        articles: [],
        sources: [{ sourceId: '444', status: 'unavailable', reason: 'timeout' }],
      });
    } finally {
      jest.useRealTimers();
    }
  });
  it.each([
    ['CAPACITY', 'capacity'],
    ['INVALID_RESPONSE', 'invalid_data'],
    ['TOO_LARGE', 'invalid_data'],
    ['HTTP_ERROR', 'provider_error'],
  ] as const)('maps %s to the safe %s outcome', async (code, expected) => {
    jest.spyOn(feeds, 'retrieve').mockRejectedValue(new FeedRequestError(code));
    await expect(service.aggregate({ sourceIds: ['444'] })).resolves.toEqual({
      articles: [],
      sources: [{ sourceId: '444', status: 'unavailable', reason: expected }],
    });
  });
});
