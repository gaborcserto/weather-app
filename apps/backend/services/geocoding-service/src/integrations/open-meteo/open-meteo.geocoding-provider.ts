import { Injectable } from '@nestjs/common';

import type {
  GeocodingLocation,
  GeocodingLookupRequest,
  GeocodingSearchRequest,
} from '@weather-news/contracts';

import { geocodingProviderConfig } from '../../config/geocoding.config';
import { type GeocodingProvider } from '../../geocoding/geocoding.provider';
import { ProviderGuard } from '../provider-guard';
import { OpenMeteoGeocodingClient } from './open-meteo.client';

@Injectable()
export class OpenMeteoGeocodingProvider implements GeocodingProvider {
  private readonly guard = new ProviderGuard(geocodingProviderConfig());

  constructor(private readonly client: OpenMeteoGeocodingClient) {}

  search(request: GeocodingSearchRequest): Promise<GeocodingLocation[]> {
    return this.guard.run((signal) =>
      this.client.search(request.query, request.language, request.limit, signal),
    );
  }

  lookup(request: GeocodingLookupRequest): Promise<GeocodingLocation | null> {
    return this.guard.run((signal) => this.client.get(request.id, request.language, signal));
  }
}
