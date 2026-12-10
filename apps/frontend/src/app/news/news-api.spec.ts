import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { provideGateway } from '../core/http/gateway';
import { decodeNewsResponse, NewsApi } from './news-api';

const article = {
  id: 'dw-en:1',
  sourceId: 'dw-en',
  title: 'Example headline',
  url: 'https://example.com/news/1',
  publishedAt: '2026-12-09T08:00:00.000Z',
};

function setup(): { api: NewsApi; http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });

  return { api: TestBed.inject(NewsApi), http: TestBed.inject(HttpTestingController) };
}

describe('NewsApi', () => {
  it('requests the selected sources as one comma-separated parameter', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.articles(['dw-en', 'telex']));
    const request = http.expectOne((candidate) => candidate.url === '/api/v1/news/articles');

    expect(request.request.params.get('sources')).toBe('dw-en,telex');
    request.flush({
      articles: [article],
      sources: [
        {
          sourceId: 'dw-en',
          status: 'available',
          freshness: {
            retrievedAt: article.publishedAt,
            staleAt: article.publishedAt,
            isStale: false,
          },
        },
        { sourceId: 'telex', status: 'unavailable', reason: 'timeout' },
      ],
    });

    await expect(result).resolves.toMatchObject({ articles: [article] });
    expect(() => api.articles(Array.from({ length: 11 }, (_, index) => `s${index}`))).toThrow(
      RangeError,
    );
  });

  it('decodes the catalog and rejects unknown regions', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.sources());
    http.expectOne('/api/v1/news/sources').flush({
      sources: [{ id: 'dw-en', name: 'DW', language: 'en', category: null, region: 'lunar' }],
    });

    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', '/relative', 'not a url'])(
    'rejects the unsafe article link %s',
    (url) => {
      expect(() =>
        decodeNewsResponse({ articles: [{ ...article, url }], sources: [] }, 'r'),
      ).toThrow();
    },
  );

  it('rejects oversized headlines rather than truncating publisher content', () => {
    const title = 'x'.repeat(301);

    expect(() =>
      decodeNewsResponse({ articles: [{ ...article, title }], sources: [] }, 'r'),
    ).toThrow();
  });
});
