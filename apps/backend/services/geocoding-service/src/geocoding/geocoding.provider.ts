import type {
  GeocodingLocation,
  GeocodingLookupRequest,
  GeocodingReverseRequest,
  GeocodingSearchRequest,
  GeocodingUnavailableReason,
} from '@weather-news/contracts';

export const GEOCODING_PROVIDER = Symbol('GEOCODING_PROVIDER');
export const REVERSE_GEOCODING_PROVIDER = Symbol('REVERSE_GEOCODING_PROVIDER');

export interface GeocodingProvider {
  search(request: GeocodingSearchRequest): Promise<GeocodingLocation[]>;
  /** The place with a stable ID in the requested language; null when the ID is unknown. */
  lookup(request: GeocodingLookupRequest): Promise<GeocodingLocation | null>;
}

/** Names the place containing a position; null when no named, country-qualified place is known. */
export interface ReverseGeocodingProvider {
  reverse(request: GeocodingReverseRequest): Promise<GeocodingLocation | null>;
}

export class GeocodingProviderFailure extends Error {
  constructor(
    readonly reason: GeocodingUnavailableReason,
    readonly recoverable: boolean,
  ) {
    super('Geocoding provider failed');
  }
}
