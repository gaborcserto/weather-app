import { Injectable } from '@nestjs/common';

import type { GeocodingLocation, GeocodingReverseRequest } from '@weather-news/contracts';

import { reverseGeocodingProviderConfig } from '../../config/geocoding.config';
import { type ReverseGeocodingProvider } from '../../geocoding/geocoding.provider';
import { ProviderGuard } from '../provider-guard';
import { NominatimReverseClient } from './nominatim.client';

@Injectable()
export class NominatimReverseProvider implements ReverseGeocodingProvider {
  private readonly guard = new ProviderGuard(reverseGeocodingProviderConfig());

  constructor(private readonly client: NominatimReverseClient) {}

  reverse(request: GeocodingReverseRequest): Promise<GeocodingLocation | null> {
    return this.guard.run((signal) => this.client.reverse(request, signal));
  }
}
