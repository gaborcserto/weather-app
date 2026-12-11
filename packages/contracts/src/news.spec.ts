import { describe, expect, it } from 'vitest';

import {
  InvalidNewsArticleError,
  InvalidNewsRequestError,
  isNewsArticleImage,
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

  it('accepts optional image metadata and copies only its known fields', () => {
    const image = { url: 'https://img.example.com/a.jpg?w=960', width: 960, height: 540 };
    const validated = validateNewsArticle({ ...article, image });

    expect(validated).toEqual({ ...article, image });
    expect(validated.image).not.toBe(image);
    expect(
      validateNewsArticle({ ...article, image: { ...image, width: null, height: null } }).image,
    ).toEqual({ url: image.url, width: null, height: null });
    expect(isNewsArticleImage(image)).toBe(true);
    expect(validateNewsArticle(article)).not.toHaveProperty('image');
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
    { image: null },
    { image: { url: 'http://img.example.com/a.jpg', width: null, height: null } },
    { image: { url: 'https://u:p@img.example.com/a.jpg', width: null, height: null } },
    { image: { url: 'javascript:alert(1)', width: null, height: null } },
    { image: { url: 'https://img.example.com/a.jpg', width: 0, height: null } },
    { image: { url: 'https://img.example.com/a.jpg', width: 1.5, height: null } },
    { image: { url: 'https://img.example.com/a.jpg', width: null, height: 10_001 } },
    { image: { url: 'https://img.example.com/a.jpg', width: null } },
    { image: { url: 'https://img.example.com/a.jpg', width: null, height: null, alt: 'x' } },
    { image: { url: `https://img.example.com/${'a'.repeat(2048)}`, width: null, height: null } },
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
