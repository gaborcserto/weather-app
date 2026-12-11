import type {
  GeocodingLanguage,
  GeocodingLookupRequest,
  GeocodingReverseRequest,
  GeocodingSearchRequest,
} from './geocoding.contracts';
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

function isLanguage(value: unknown): value is GeocodingLanguage {
  return value === 'hu' || value === 'en';
}

/** Validates a stable location identifier and the language to name the place in. */
export function validateGeocodingLookup(value: unknown): Omit<GeocodingLookupRequest, 'requestId'> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('id' in value) ||
    !isLocationId(value.id) ||
    !('language' in value) ||
    !isLanguage(value.language)
  ) {
    throw new InvalidGeocodingRequestError();
  }

  return { id: value.id, language: value.language };
}

/** Provider location identifiers are positive safe integers. */
export function isLocationId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

/** Validates WGS84 coordinates in degrees and the preferred language of a reverse lookup. */
export function validateGeocodingReverse(
  value: unknown,
): Omit<GeocodingReverseRequest, 'requestId'> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('latitude' in value) ||
    !isCoordinate(value.latitude, 90) ||
    !('longitude' in value) ||
    !isCoordinate(value.longitude, 180) ||
    !('language' in value) ||
    (value.language !== 'hu' && value.language !== 'en')
  ) {
    throw new InvalidGeocodingRequestError();
  }

  return { latitude: value.latitude, longitude: value.longitude, language: value.language };
}
