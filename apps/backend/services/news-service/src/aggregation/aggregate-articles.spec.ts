import { describe, expect, it } from 'vitest';

import type { NewsArticle } from '@weather-news/contracts';

import { aggregateArticles } from './aggregate-articles';

const article = (
  sourceId: string,
  id: string,
  url: string,
  publishedAt: string | null,
): NewsArticle => ({ sourceId, id, url, publishedAt, title: 'Headline' });

describe('aggregateArticles', () => {
  it('orders deterministically, chooses duplicate winners, and leaves snapshots untouched', () => {
    const older = article('b', 'one', 'https://example.com/same', '2025-01-01T00:00:00.000Z');
    const newer = article('a', 'two', older.url, '2025-02-01T00:00:00.000Z');
    const undated = article('a', 'three', 'https://example.com/other', null);
    const feeds = [Object.freeze([older, undated]), Object.freeze([newer])];

    expect(aggregateArticles(feeds)).toEqual([newer, undated]);
    expect(aggregateArticles([...feeds].reverse())).toEqual([newer, undated]);
    expect(feeds[0]).toEqual([older, undated]);
  });

  it('keeps equal headlines and identifiers from different sources with different URLs', () => {
    const first = article('a', 'id', 'https://example.com/a', null);
    const second = article('b', 'id', 'https://example.com/b', null);

    expect(aggregateArticles([[second, first]])).toEqual([first, second]);
  });
  it('applies the limit after removing source-scoped duplicates', () => {
    const entries = Array.from({ length: 101 }, (_, index) =>
      article('a', String(index).padStart(3, '0'), `https://example.com/${index}`, null),
    );
    const duplicate = article('a', '000', 'https://example.com/different', null);

    const result = aggregateArticles([[...entries, duplicate]]);

    expect(result).toHaveLength(100);
    expect(result.map(({ id }) => id)).toEqual(entries.slice(0, 100).map(({ id }) => id));
  });
  it('uses stable ties and preserves distinct fragments and query strings', () => {
    const timestamp = '2025-01-01T00:00:00.000Z';
    const first = article('a', 'one', 'https://example.com/story#one', timestamp);
    const second = article('a', 'two', 'https://example.com/story#two', timestamp);
    const third = article('b', 'one', 'https://example.com/story?edition=2', timestamp);
    expect(aggregateArticles([[third, second], [first]])).toEqual([first, second, third]);
    expect(aggregateArticles([[first], [second, third]])).toEqual([first, second, third]);
  });
});
