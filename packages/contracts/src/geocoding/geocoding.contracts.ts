import type { DataFreshness } from '../common/freshness.contracts';
import type { GeographicCoordinates, GeographicExtent } from '../common/geographic.contracts';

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
  /**
   * Extent of the named settlement when the provider reports one (reverse lookups). Clients use
   * it to recognise the same settlement found through search at different coordinates.
   */
  extent?: GeographicExtent;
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

export interface GeocodingReverseRequest extends GeographicCoordinates {
  requestId: string;
  /** Preferred language; untranslated names may be returned. */
  language: GeocodingLanguage;
}

export interface GeocodingReverseResponse {
  /**
   * The named place containing the coordinates, or null when no named place is known there (for
   * example at sea). The location keeps the requested coordinates, not the place's centre, and its
   * timezone may be null: weather responses supply the authoritative zone.
   */
  location: GeocodingLocation | null;
  freshness: DataFreshness;
}
