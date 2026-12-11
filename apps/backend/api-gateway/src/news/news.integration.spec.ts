import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { beforeAll, expect, it, vi } from 'vitest';

import { newsPatterns } from '@weather-news/contracts';

import { startGateway, startTcpService } from '../test-support/gateway-transport';
import { withCleanup } from '../test-support/transport-lifecycle';

type NewsFeedClientClass = {
  prototype: { get(id: string, signal?: AbortSignal): Promise<unknown> };
};

let NewsModule: Type<unknown>;
let NewsFeedClient: NewsFeedClientClass;

beforeAll(async () => {
  // Load sequentially: concurrent loads can evaluate a shared module twice and break DI identity.
  const app = await vi.importActual<{ AppModule: Type<unknown> }>(
    '../../../services/news-service/src/app.module',
  );
  const client = await vi.importActual<{ NewsFeedClient: NewsFeedClientClass }>(
    '../../../services/news-service/src/feed/transport/news-feed.client',
  );
  NewsModule = app.AppModule;
  NewsFeedClient = client.NewsFeedClient;
});

const empty = '<rss version="2.0"><channel/></rss>';
const rss =
  '<rss version="2.0"><channel><item><title>RSS</title><link>https://example.com/rss</link></item></channel></rss>';
const atom =
  '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom</title><link href="https://example.com/atom"/><published>2025-01-01T00:00:00Z</published></entry></feed>';

function feed(body: string) {
  return Buffer.from(body);
}

async function startNews(register: Parameters<typeof startTcpService>[1]) {
  const { port } = await startTcpService(
    () =>
      NestFactory.createMicroservice(NewsModule, {
        transport: Transport.TCP,
        options: { host: '127.0.0.1', port: 0 },
        logger: false,
      }),
    register,
  );
  const gateway = await startGateway(
    {
      NEWS_HOST: '127.0.0.1',
      NEWS_PORT: String(port),
      TCP_TIMEOUT_MS: '500',
      NEWS_TCP_TIMEOUT_MS: '11000',
      OPENAPI_ENABLED: 'true',
    },
    register,
  );

  return { gateway, port };
}

function getNews(gateway: number, path: string, waitMs = 5000) {
  return fetch('http://127.0.0.1:' + gateway + '/api/v1/news/' + path, {
    headers: { 'x-request-id': 'news-integration', connection: 'close' },
    signal: AbortSignal.timeout(waitMs),
  });
}

async function assertNewsResponsesMatchOpenApi(
  gateway: number,
  catalog: Record<string, unknown>,
  mixed: Record<string, unknown>,
): Promise<void> {
  const response = await fetch(`http://127.0.0.1:${gateway}/api/openapi.json`, {
    headers: { connection: 'close' },
    signal: AbortSignal.timeout(5000),
  });
  expect(response.status).toBe(200);
  const document = (await response.json()) as {
    components: {
      schemas: Record<
        string,
        {
          required?: string[];
          properties?: Record<
            string,
            {
              type?: string;
              nullable?: boolean;
              allOf?: Array<{ $ref?: string }>;
              items?: { oneOf?: Array<{ $ref?: string }> };
            }
          >;
        }
      >;
    };
  };
  const schemas = document.components.schemas;

  expect(schemas.NewsCatalogModel.required).toEqual(['sources']);
  expect(Object.keys(catalog).sort()).toEqual(
    Object.keys(schemas.NewsCatalogModel.properties ?? {}).sort(),
  );
  expect(schemas.NewsResponseModel.required).toEqual(['articles', 'sources']);
  expect(Object.keys(mixed).sort()).toEqual(
    Object.keys(schemas.NewsResponseModel.properties ?? {}).sort(),
  );
  expect(schemas.NewsArticleModel.required).toEqual([
    'id',
    'sourceId',
    'title',
    'url',
    'publishedAt',
  ]);
  expect(schemas.NewsArticleModel.properties?.publishedAt).toMatchObject({
    type: 'string',
    nullable: true,
  });
  expect(schemas.NewsArticleModel.required).not.toContain('image');
  expect(schemas.NewsArticleModel.properties?.image?.allOf).toEqual([
    { $ref: '#/components/schemas/NewsArticleImageModel' },
  ]);
  expect(schemas.NewsArticleImageModel.required).toEqual(['url', 'width', 'height']);
  expect(schemas.NewsResponseModel.properties?.sources.items?.oneOf).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ $ref: '#/components/schemas/AvailableNewsSourceModel' }),
      expect.objectContaining({ $ref: '#/components/schemas/UnavailableNewsSourceModel' }),
    ]),
  );
}

it('serves the catalog and validated aggregates through the production Gateway and News module', async () => {
  await withCleanup(async (register) => {
    const get = vi.spyOn(NewsFeedClient.prototype, 'get');
    register(() => {
      get.mockRestore();
    });
    const { gateway, port } = await startNews(register);
    const tcp = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port },
    });
    register(() => tcp.close());

    const catalog = await getNews(gateway, 'sources');
    expect(catalog.status).toBe(200);
    const sources: Record<string, unknown> = await catalog.json();
    const catalogIds = (sources.sources as Array<{ id: string }>).map(({ id }) => id);
    expect(catalogIds).toEqual(expect.arrayContaining(['444', 'dw-en', 'guardian-world']));
    expect(catalogIds).toHaveLength(23);
    expect(get).not.toHaveBeenCalled();
    await expect(
      firstValueFrom(tcp.send(newsPatterns.sources, { requestId: 'direct' }).pipe(timeout(2000))),
    ).resolves.toEqual(sources);
    await expect(
      firstValueFrom(tcp.send(newsPatterns.articles, { sourceIds: [] }).pipe(timeout(2000))),
    ).rejects.toEqual({ code: 'INVALID_NEWS_REQUEST' });
    for (const path of [
      'articles',
      'articles?sources=444,444',
      'articles?sources=BAD',
      'articles?sources=444,missing',
      'articles?sources=444&sources=dw-en',
    ]) {
      const result = await getNews(gateway, path);
      expect(result.status).toBe(400);
      expect(await result.json()).toMatchObject({
        code: 'INVALID_REQUEST',
        requestId: 'news-integration',
      });
    }
    const noSelection = await getNews(gateway, 'articles?sources=');
    expect(await noSelection.json()).toEqual({ articles: [], sources: [] });
    expect(get).not.toHaveBeenCalled();

    get.mockImplementation(async (id) => {
      if (id === 'guardian-world') {
        throw new Error('private upstream details');
      }

      return feed(id === '444' ? rss : atom);
    });
    const mixed = await getNews(gateway, 'articles?sources=444,guardian-world,dw-en');
    expect(mixed.status).toBe(200);
    const mixedBody: Record<string, unknown> = await mixed.json();
    expect(mixedBody).toEqual({
      articles: [
        {
          id: expect.any(String),
          sourceId: 'dw-en',
          title: 'Atom',
          url: 'https://example.com/atom',
          publishedAt: '2025-01-01T00:00:00.000Z',
        },
        {
          id: expect.any(String),
          sourceId: '444',
          title: 'RSS',
          url: 'https://example.com/rss',
          publishedAt: null,
        },
      ],
      sources: [
        {
          sourceId: '444',
          status: 'available',
          freshness: {
            retrievedAt: expect.any(String),
            staleAt: expect.any(String),
            isStale: false,
          },
        },
        { sourceId: 'guardian-world', status: 'unavailable', reason: 'provider_error' },
        {
          sourceId: 'dw-en',
          status: 'available',
          freshness: {
            retrievedAt: expect.any(String),
            staleAt: expect.any(String),
            isStale: false,
          },
        },
      ],
    });
    await assertNewsResponsesMatchOpenApi(gateway, sources, mixedBody);
    const failed = await getNews(gateway, 'articles?sources=guardian-world');
    expect(failed.status).toBe(200);
    expect(await failed.json()).toEqual({
      articles: [],
      sources: [{ sourceId: 'guardian-world', status: 'unavailable', reason: 'provider_error' }],
    });

    get.mockResolvedValue(feed(empty));
    const validEmpty = await getNews(gateway, 'articles?sources=444');
    expect(validEmpty.status).toBe(200);
    expect(await validEmpty.json()).toMatchObject({
      articles: [],
      sources: [{ sourceId: '444', status: 'available' }],
    });
  });
}, 15000);

it('delivers deadline-limited partial results after the ordinary Gateway budget has elapsed', async () => {
  await withCleanup(async (register) => {
    const get = vi.spyOn(NewsFeedClient.prototype, 'get').mockImplementation((id, signal) => {
      if (id === '444') {
        return Promise.resolve(feed(rss));
      }

      // Hold the transport fixture until the aggregate signal interrupts it.
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('interrupted')), { once: true });
      });
    });
    register(() => {
      get.mockRestore();
    });
    const { gateway } = await startNews(register);

    const result = await getNews(gateway, 'articles?sources=444,dw-en', 14000);

    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      articles: [{ title: 'RSS' }],
      sources: [
        { sourceId: '444', status: 'available' },
        { sourceId: 'dw-en', status: 'unavailable', reason: 'timeout' },
      ],
    });
  });
}, 18000);
