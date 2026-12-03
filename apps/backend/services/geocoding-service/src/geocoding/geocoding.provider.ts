import type {
  GeocodingLocation,
  GeocodingSearchRequest,
  GeocodingUnavailableReason,
} from '@weather-news/contracts';

export const GEOCODING_PROVIDER = Symbol('GEOCODING_PROVIDER');

export interface GeocodingProvider {
  search(request: GeocodingSearchRequest): Promise<GeocodingLocation[]>;
}

export class GeocodingProviderFailure extends Error {
  constructor(
    readonly reason: GeocodingUnavailableReason,
    readonly recoverable: boolean,
  ) {
    super('Geocoding provider failed');
  }
}
