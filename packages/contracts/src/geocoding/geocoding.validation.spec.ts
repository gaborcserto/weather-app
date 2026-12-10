import { describe, expect, it } from 'vitest';

import { InvalidGeocodingRequestError, validateGeocodingSearch } from '../index';

describe('geocoding request validation', () => {
  it('normalizes valid Unicode without changing other values', () => {
    expect(validateGeocodingSearch({ query: 'Pe\u0301cs', language: 'hu', limit: 10 })).toEqual({
      query: 'Pécs',
      language: 'hu',
      limit: 10,
    });
  });

  it('counts Unicode code points at the maximum length', () => {
    const query = '😀'.repeat(100);

    expect(validateGeocodingSearch({ query, language: 'en', limit: 1 })).toEqual({
      query,
      language: 'en',
      limit: 1,
    });
    expect(() => validateGeocodingSearch({ query: query + 'a', language: 'en', limit: 1 })).toThrow(
      InvalidGeocodingRequestError,
    );
  });

  it.each([
    ['short query', { query: 'ab', language: 'en', limit: 10 }],
    ['control character', { query: 'Ab\u0000c', language: 'en', limit: 10 }],
    ['unpaired surrogate', { query: 'Ab\uD800', language: 'en', limit: 10 }],
    ['unsupported language', { query: 'Pécs', language: 'fr', limit: 10 }],
    ['limit above maximum', { query: 'Pécs', language: 'hu', limit: 11 }],
  ])('rejects %s with the public error type and message', (_name, input) => {
    expect(() => validateGeocodingSearch(input)).toThrow(InvalidGeocodingRequestError);
    expect(() => validateGeocodingSearch(input)).toThrow('Invalid geocoding request');
  });
});
