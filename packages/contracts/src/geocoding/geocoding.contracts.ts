import type { DataFreshness } from '../common/freshness.contracts';
import type { GeographicCoordinates } from '../common/geographic.contracts';

/** An empty search is successful; these reasons describe failures with no usable cached result. */
export type GeocodingUnavailableReason =
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_INVALID_RESPONSE'
  | 'INTERNAL_ERROR';

export type GeocodingLanguage = 'hu' | 'en';

export interface GeocodingLocation extends GeographicCoordinates {
  name: string;
  country: string | null;
  countryCode: string | null;
  /** Display names for disambiguation, not fixed levels or subdivision codes. */
  administrativeAreas: string[];
  timezone: string | null;
}

export interface GeocodingSearchRequest {
  requestId: string;
  /** NFC text, 3 to 100 Unicode code points, without surrounding whitespace or controls. */
  query: string;
  /** Preferred language; untranslated names may be returned. */
  language: GeocodingLanguage;
  /** Maximum result count, from 1 to GEOCODING_RESULT_LIMIT. */
  limit: number;
}

export interface GeocodingSearchResponse {
  /** Ranked matches; ordering and completeness may vary. Empty means no matches. */
  locations: GeocodingLocation[];
  freshness: DataFreshness;
}
