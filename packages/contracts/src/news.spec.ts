import { describe, expect, it } from 'vitest';

import {
  InvalidNewsArticleError,
  InvalidNewsRequestError,
  NEWS_SOURCE_SELECTION_LIMIT,
  newsPatterns,
  validateNewsArticle,
  validateNewsRequest,
  type NewsResponse,
} from './index';

const article = {
  id: 'article-001',
  sourceId: 'bbc-world',
  title: 'Árvíztűrő tükörfúrógép',
  url: 'https://example.com/news/1',
  publishedAt: '2026-12-06T12:30:00.000Z',
};

describe('news request validation', () => {
  it('accepts empty and diverse source selections', () => {
    expect(validateNewsRequest({ sourceIds: [] })).toEqual({ sourceIds: [] });
    expect(validateNewsRequest({ sourceIds: ['444', 'bbc-world', '24-hu'] })).toEqual({
      sourceIds: ['444', 'bbc-world', '24-hu'],
    });
    expect(newsPatterns.articles).toBe('news.articles.get');
  });

  it('accepts the source selection limit', () => {
    const sourceIds = Array.from({ length: NEWS_SOURCE_SELECTION_LIMIT }, (_, i) => `source-${i}`);
    expect(validateNewsRequest({ sourceIds })).toEqual({ sourceIds });
  });

  it.each([
    null,
    {},
    { sourceIds: '444' },
    { sourceIds: ['444', '444'] },
    { sourceIds: ['Bad'] },
    { sourceIds: ['a--b'] },
    { sourceIds: ['a'.repeat(65)] },
    { sourceIds: Array.from({ length: 11 }, (_, i) => `s-${i}`) },
    { sourceIds: [], extra: true },
  ])('rejects invalid selection %o', (input) => {
    expect(() => validateNewsRequest(input)).toThrow(InvalidNewsRequestError);
  });
});

describe('news article validation', () => {
  it('accepts Unicode headlines and nullable publication dates', () => {
    expect(validateNewsArticle(article)).toEqual(article);
    expect(validateNewsArticle({ ...article, publishedAt: null }).publishedAt).toBeNull();
  });

  it.each([
    { title: '' },
    { title: '   ' },
    { title: 'a'.repeat(301) },
    { title: '\ud800' },
    { title: 'bad\nheadline' },
    { url: 'javascript:alert(1)' },
    { url: 'https://user:pass@example.com/' },
    { url: 'https://example.com/a b' },
    { url: '/relative' },
    { publishedAt: '2026-02-30T12:30:00.000Z' },
    { publishedAt: '2026-12-06' },
    { publishedAt: undefined },
    { sourceId: 'UPPER' },
  ])('rejects invalid article field %o', (change) => {
    expect(() => validateNewsArticle({ ...article, ...change })).toThrow(InvalidNewsArticleError);
  });

  it('represents mixed, empty and failed source outcomes without transport errors', () => {
    const response: NewsResponse = {
      articles: [article],
      sources: [
        {
          sourceId: 'bbc-world',
          status: 'available',
          freshness: {
            retrievedAt: '2026-12-06T12:00:00.000Z',
            staleAt: '2026-12-06T12:10:00.000Z',
            isStale: true,
          },
        },
        { sourceId: '444', status: 'unavailable', reason: 'timeout' },
      ],
    };
    expect(response.sources.map((source) => source.status)).toEqual(['available', 'unavailable']);
    expect({ articles: [], sources: [] } satisfies NewsResponse).toEqual({
      articles: [],
      sources: [],
    });
  });
});
