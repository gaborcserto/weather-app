import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module';
import { NewsSourceRegistry } from '../sources/news-source.registry';
import type { NewsSourceDefinition } from '../sources/news-sources';
import { NewsFeedService, NewsSourceError } from './news-feed.service';
import { InvalidNewsFeedError } from './parsing/news-feed.parser';
import { NewsXmlError } from './parsing/xml/news-xml.parser';
import { FeedRequestError, NewsFeedClient, type FeedResponse } from './transport/news-feed.client';

const source: NewsSourceDefinition = {
  id: 'test',
  name: 'Publisher',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://example.com/feed',
  enabled: true,
  cachePolicy: 'no-store',
};
const response = (xml: string): FeedResponse => ({
  status: 200,
  body: Buffer.from(xml),
  headers: { 'cache-control': 'no-store' },
});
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
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['RSS', rss],
    ['Atom', atom],
  ])('retrieves and normalizes %s using the registry source', async (_format, xml) => {
    const get = jest.spyOn(client, 'get').mockResolvedValue(response(xml));

    const result = await service.retrieve('test');

    expect(get).toHaveBeenCalledWith('test', expect.any(AbortSignal));
    expect(result.source).toEqual({
      id: 'test',
      name: 'Publisher',
      language: 'en',
      category: null,
      region: 'global',
    });
    expect(result.articles).toHaveLength(1);
    expect(result.articles[0]).toMatchObject({
      title: 'Good',
      sourceId: 'test',
      url: 'https://example.com/story',
    });
    expect(result.headers).toEqual({ 'cache-control': 'no-store' });
  });

  it('rejects unknown and disabled sources before network activity', async () => {
    const get = jest.spyOn(client, 'get');
    await expect(service.retrieve('missing')).rejects.toEqual(
      new NewsSourceError('UNKNOWN_SOURCE'),
    );
    await expect(service.retrieve('disabled')).rejects.toEqual(
      new NewsSourceError('DISABLED_SOURCE'),
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('preserves empty feeds and rejects invalid feeds and XML security failures', async () => {
    const get = jest.spyOn(client, 'get');
    get.mockResolvedValueOnce(response('<rss version="2.0"><channel/></rss>'));
    get.mockResolvedValueOnce(response('<feed/>'));
    get.mockResolvedValueOnce(response('<!DOCTYPE rss><rss/>'));

    expect((await service.retrieve('test')).articles).toEqual([]);
    await expect(service.retrieve('test')).rejects.toBeInstanceOf(InvalidNewsFeedError);
    await expect(service.retrieve('test')).rejects.toEqual(new NewsXmlError('PROHIBITED'));
  });

  it.each(['TIMEOUT', 'TOO_LARGE', 'INVALID_RESPONSE', 'UNAVAILABLE'] as const)(
    'preserves safe %s transport failures',
    async (code) => {
      jest.spyOn(client, 'get').mockRejectedValue(new FeedRequestError(code));
      await expect(service.retrieve('test')).rejects.toEqual(new FeedRequestError(code));
    },
  );

  it('rejects a 304 without cached content', async () => {
    jest
      .spyOn(client, 'get')
      .mockResolvedValue({ status: 304, body: new Uint8Array(), headers: {} });
    await expect(service.retrieve('test')).rejects.toEqual(
      new FeedRequestError('INVALID_RESPONSE'),
    );
  });
});

it('resolves production dependencies without fetching during startup', async () => {
  const get = jest.spyOn(NewsFeedClient.prototype, 'get');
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
