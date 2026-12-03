import type { DataFreshness } from '../common/freshness.contracts';
import type { GeographicCoordinates } from '../common/geographic.contracts';

export type GeocodingLanguage = 'hu' | 'en';

export interface GeocodingLocation extends GeographicCoordinates {
  id: string;
  name: string;
  country: string | null;
  countryCode: string | null;
  admin1: string | null;
  admin2: string | null;
  admin3: string | null;
  admin4: string | null;
  timezone: string | null;
}

export interface GeocodingSearchRequest {
  requestId: string;
  query: string;
  language: GeocodingLanguage;
  limit: number;
}

export interface GeocodingSearchResponse {
  locations: GeocodingLocation[];
  freshness: DataFreshness;
}
