import { describe, expect, it } from 'vitest';

import {
  InvalidGeocodingRequestError,
  validateGeocodingLookup,
  validateGeocodingReverse,
  validateGeocodingSearch,
} from '../index';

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

describe('reverse geocoding request validation', () => {
  it('accepts coordinates at the WGS84 bounds and drops unknown fields', () => {
    expect(
      validateGeocodingReverse({ latitude: -90, longitude: 180, language: 'hu', extra: true }),
    ).toEqual({ latitude: -90, longitude: 180, language: 'hu' });
  });

  it.each([
    ['latitude above 90', { latitude: 90.01, longitude: 0, language: 'en' }],
    ['longitude below -180', { latitude: 0, longitude: -180.5, language: 'en' }],
    ['non-finite latitude', { latitude: Number.NaN, longitude: 0, language: 'en' }],
    ['string coordinate', { latitude: '47.5', longitude: 19, language: 'en' }],
    ['missing longitude', { latitude: 47.5, language: 'en' }],
    ['unsupported language', { latitude: 47.5, longitude: 19, language: 'de' }],
    ['array payload', [47.5, 19]],
  ])('rejects %s', (_name, input) => {
    expect(() => validateGeocodingReverse(input)).toThrow(InvalidGeocodingRequestError);
  });
});

describe('geocoding lookup validation', () => {
  it('accepts a positive safe integer identifier and a supported language', () => {
    expect(validateGeocodingLookup({ id: 2761369, language: 'hu', extra: true })).toEqual({
      id: 2761369,
      language: 'hu',
    });
  });

  it.each([
    ['zero', { id: 0, language: 'en' }],
    ['negative', { id: -1, language: 'en' }],
    ['fraction', { id: 1.5, language: 'en' }],
    ['unsafe integer', { id: Number.MAX_SAFE_INTEGER + 1, language: 'en' }],
    ['string identifier', { id: '2761369', language: 'en' }],
    ['unsupported language', { id: 1, language: 'de' }],
    ['missing language', { id: 1 }],
    ['array', [1, 'en']],
  ])('rejects a %s', (_name, input) => {
    expect(() => validateGeocodingLookup(input)).toThrow(InvalidGeocodingRequestError);
  });
});
