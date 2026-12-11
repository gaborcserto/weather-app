import { describe, expect, it } from 'vitest';

import * as contracts from '@weather-news/contracts';

import * as mirror from './contract-constants';

describe('contract constant mirror', () => {
  it.each([
    'GEOCODING_RESULT_LIMIT',
    'WEATHER_BATCH_LIMIT',
    'NEWS_SOURCE_REGIONS',
    'NEWS_SOURCE_SELECTION_LIMIT',
    'NEWS_SOURCE_ID_MAX_LENGTH',
    'NEWS_ARTICLES_LIMIT',
    'NEWS_ARTICLE_ID_MAX_LENGTH',
    'NEWS_HEADLINE_MAX_LENGTH',
    'NEWS_ARTICLE_URL_MAX_LENGTH',
    'NEWS_IMAGE_URL_MAX_LENGTH',
    'NEWS_IMAGE_DIMENSION_MAX',
    'NEWS_UNAVAILABLE_REASONS',
  ] as const)('matches the contract value of %s', (name) => {
    expect(mirror[name]).toEqual(contracts[name]);
  });

  it('matches the query length bounds of the contract request validation', () => {
    const accepts = (length: number): boolean => {
      try {
        contracts.validateGeocodingSearch({ query: 'a'.repeat(length), language: 'en', limit: 1 });

        return true;
      } catch {
        return false;
      }
    };

    expect(accepts(mirror.GEOCODING_QUERY_MIN_LENGTH - 1)).toBe(false);
    expect(accepts(mirror.GEOCODING_QUERY_MIN_LENGTH)).toBe(true);
    expect(accepts(mirror.GEOCODING_QUERY_MAX_LENGTH)).toBe(true);
    expect(accepts(mirror.GEOCODING_QUERY_MAX_LENGTH + 1)).toBe(false);
  });
});
