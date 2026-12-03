import type { GeocodingSearchRequest } from './geocoding.contracts';
import { GEOCODING_RESULT_LIMIT } from './geocoding.patterns';

export class InvalidGeocodingRequestError extends Error {
  constructor() {
    super('Invalid geocoding request');
    this.name = 'InvalidGeocodingRequestError';
  }
}

export function validateGeocodingSearch(value: unknown): Omit<GeocodingSearchRequest, 'requestId'> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidGeocodingRequestError();
  }

  if (
    !('query' in value) ||
    typeof value.query !== 'string' ||
    !('language' in value) ||
    (value.language !== 'hu' && value.language !== 'en') ||
    !('limit' in value) ||
    typeof value.limit !== 'number' ||
    !Number.isInteger(value.limit) ||
    value.limit < 1 ||
    value.limit > GEOCODING_RESULT_LIMIT
  ) {
    throw new InvalidGeocodingRequestError();
  }

  const query = value.query.normalize('NFC');
  const characters = Array.from(query);
  const length = characters.length;

  if (
    query.trim() !== query ||
    length < 3 ||
    length > 100 ||
    characters.some((character) => {
      const code = character.codePointAt(0);

      return code !== undefined && (code < 32 || (code >= 127 && code <= 159));
    }) ||
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(query)
  ) {
    throw new InvalidGeocodingRequestError();
  }

  return { query, language: value.language, limit: value.limit };
}
