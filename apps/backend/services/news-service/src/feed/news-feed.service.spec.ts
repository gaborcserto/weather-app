import { NestFactory } from '@nestjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../app.module';
import { NewsSourceRegistry } from '../sources/news-source.registry';
import type { NewsSourceDefinition } from '../sources/news-sources';
import { NewsFeedService, NewsSourceError } from './news-feed.service';
import { InvalidNewsFeedError } from './parsing/news-feed.parser';
import { NewsXmlError } from './parsing/xml/news-xml.parser';
import { FeedRequestError, NewsFeedClient } from './transport/news-feed.client';

const source: NewsSourceDefinition = {
  id: 'test',
  name: 'Publisher',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://example.com/feed',
  enabled: true,
};
const response = (xml: string) => Buffer.from(xml);
const rss =
  '<rss version="2.0"><channel><item><title>Good</title><link>https://example.com/story</link></item><item><title>Invalid</title></item></channel></rss>';
const atom =
  '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Good</title><link href="https://example.com/story"/></entry></feed>';

describe('NewsFeedService', () => {
  let registry: NewsSourceRegistry;
  let client: NewsFeedClient;
  let service: NewsFeedService;

  beforeEach(() => {
    registry = new NewsSourceRegistry([source, { ...source, id: 'disabled', enabled: false }]);
    client = new NewsFeedClient(registry);
    service = new NewsFeedService(registry, client);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['RSS', rss],
    ['Atom', atom],
  ])('retrieves and normalizes %s using the registry source', async (_format, xml) => {
    const get = vi.spyOn(client, 'get').mockResolvedValue(response(xml));

    const result = await service.retrieve('test');

    expect(get).toHaveBeenCalledWith('test', expect.any(AbortSignal));
    expect(result.articles).toHaveLength(1);
    expect(result.articles[0]).toMatchObject({
      title: 'Good',
      sourceId: 'test',
      url: 'https://example.com/story',
    });
    expect(result.freshness).toEqual({
      retrievedAt: expect.any(String),
      staleAt: result.freshness.retrievedAt,
      isStale: false,
    });
  });

  it('rejects unknown and disabled sources before network activity', async () => {
    const get = vi.spyOn(client, 'get');
    await expect(service.retrieve('missing')).rejects.toEqual(
      new NewsSourceError('UNKNOWN_SOURCE'),
    );
    await expect(service.retrieve('disabled')).rejects.toEqual(
      new NewsSourceError('DISABLED_SOURCE'),
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('preserves empty feeds and rejects invalid feeds and XML security failures', async () => {
    const get = vi.spyOn(client, 'get');
    get.mockResolvedValueOnce(response('<rss version="2.0"><channel/></rss>'));
    get.mockResolvedValueOnce(response('<feed/>'));
    get.mockResolvedValueOnce(response('<!DOCTYPE rss><rss/>'));

    expect((await service.retrieve('test')).articles).toEqual([]);
    await expect(service.retrieve('test')).rejects.toBeInstanceOf(InvalidNewsFeedError);
    await expect(service.retrieve('test')).rejects.toEqual(new NewsXmlError('PROHIBITED'));
  });

  it('delivers images only when enabled and defaults to disabled', async () => {
    const imageSource: NewsSourceDefinition = {
      ...source,
      id: 'images',
      images: { extraction: 'media', hosts: ['img.example.com'] },
    };
    const imageRegistry = new NewsSourceRegistry([imageSource]);
    const imageClient = new NewsFeedClient(imageRegistry);
    const feed = response(
      '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>Good</title><link>https://example.com/story</link><media:thumbnail url="https://img.example.com/a.jpg"/></item></channel></rss>',
    );
    vi.spyOn(imageClient, 'get').mockResolvedValue(feed);

    const enabled = new NewsFeedService(imageRegistry, imageClient, true);
    const disabled = new NewsFeedService(imageRegistry, imageClient, false);
    const unset = new NewsFeedService(imageRegistry, imageClient);

    expect((await enabled.retrieve('images')).articles[0]?.image).toEqual({
      url: 'https://img.example.com/a.jpg',
      width: null,
      height: null,
    });
    expect((await disabled.retrieve('images')).articles[0]).toEqual(
      expect.not.objectContaining({ image: expect.anything() }),
    );
    expect((await disabled.retrieve('images')).articles[0]?.title).toBe('Good');
    expect((await unset.retrieve('images')).articles[0]).not.toHaveProperty('image');
  });

  it.each(['TIMEOUT', 'TOO_LARGE', 'INVALID_RESPONSE', 'UNAVAILABLE'] as const)(
    'preserves safe %s transport failures',
    async (code) => {
      vi.spyOn(client, 'get').mockRejectedValue(new FeedRequestError(code));
      await expect(service.retrieve('test')).rejects.toEqual(new FeedRequestError(code));
    },
  );
});

it('resolves production dependencies without fetching during startup', async () => {
  const get = vi.spyOn(NewsFeedClient.prototype, 'get');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    expect(app.get(NewsFeedService)).toBeInstanceOf(NewsFeedService);
    expect(app.get(NewsFeedClient)).toBeInstanceOf(NewsFeedClient);
    expect(get).not.toHaveBeenCalled();
  } finally {
    await app.close();
    get.mockRestore();
  }
});
