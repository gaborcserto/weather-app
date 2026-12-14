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
  // Opaque, language-independent place ID; absent for reverse lookups. Identifiers are tied to the
  // configured geocoding data and may not resolve after it changes.
  id?: number;
  name: string;
  country: string | null;
  countryCode: string | null;
  /** Display names for disambiguation, not fixed levels or subdivision codes. */
  administrativeAreas: string[];
  timezone: string | null;
  // Reported for reverse lookups; clients use it to recognise the same settlement found through
  // search.
  extent?: GeographicExtent;
}

export interface GeocodingSearchRequest {
  requestId: string;
  /** NFC text, 3 to 100 Unicode code points, without surrounding whitespace or controls. */
  query: string;
  /** Preferred language; untranslated names may be returned. */
  language: GeocodingLanguage;
  limit: number;
}

export interface GeocodingSearchResponse {
  /** Ranked matches; ordering and completeness may vary. Empty means no matches. */
  locations: GeocodingLocation[];
  freshness: DataFreshness;
}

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
  // Keeps the requested coordinates, not the place's centre; its timezone may be null because
  // weather responses supply the authoritative zone.
  location: GeocodingLocation | null;
  freshness: DataFreshness;
}
