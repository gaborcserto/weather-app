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
  /**
   * Opaque, stable identifier of the place, the same in every language; resolve it with a lookup to
   * name the place in another language. Present for search and lookup results; absent for reverse
   * lookups, which name a position instead. Identifiers are tied to the configured geocoding data
   * and may not resolve after it changes.
   */
  id?: number;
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

/** Names one known place in a language, by the stable identifier a search returned. */
export interface GeocodingLookupRequest {
  requestId: string;
  /** Positive safe integer from {@link GeocodingLocation.id}. */
  id: number;
  /** Preferred language; untranslated names may be returned. */
  language: GeocodingLanguage;
}

export interface GeocodingLookupResponse {
  /** The place in the requested language, or null when the provider no longer knows the ID. */
  location: GeocodingLocation | null;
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
