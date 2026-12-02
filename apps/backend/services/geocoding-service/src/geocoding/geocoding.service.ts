import { Injectable, Logger } from '@nestjs/common';
import { RequestCoalescer } from '@weather-news/backend-common';
import {
  validateGeocodingSearch,
  type GeocodingSearchRequest,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';
import { geocodingConfig } from '../config/geocoding.config';
import { OpenMeteoGeocodingClient } from '../integrations/open-meteo/open-meteo.client';
import { GeocodingProvider, isRecoverable } from './geocoding.provider';
import { GeocodingCache } from './geocoding.cache';

@Injectable()
export class GeocodingService {
  private readonly config = geocodingConfig();
  private readonly cache = new GeocodingCache(this.config);
  private readonly pending = new RequestCoalescer<GeocodingSearchResponse>(
    this.config.inFlightLimit,
  );
  private readonly provider: GeocodingProvider;
  private readonly logger = new Logger(GeocodingService.name);

  constructor(client: OpenMeteoGeocodingClient) {
    this.provider = new GeocodingProvider(client, this.config);
  }

  search(request: GeocodingSearchRequest): Promise<GeocodingSearchResponse> {
    const normalized = { ...validateGeocodingSearch(request), requestId: request.requestId };
    const key = JSON.stringify([normalized.query, normalized.language, normalized.limit]);
    const cached = this.cache.lookup(key);

    if (cached.status === 'fresh') {
      return Promise.resolve(cached.value);
    }

    return this.pending.run(key, () => this.refresh(key, normalized));
  }

  private async refresh(
    key: string,
    request: GeocodingSearchRequest,
  ): Promise<GeocodingSearchResponse> {
    try {
      const locations = await this.provider.search(request);

      return this.cache.store(key, locations);
    } catch (error) {
      if (!isRecoverable(error)) {
        throw error;
      }

      this.logger.warn({
        event: 'geocoding-provider-failure',
        code: error instanceof Error ? error.name : 'UNKNOWN',
      });

      const retained = this.cache.lookup(key);

      if (retained.status === 'expired' && retained.value.locations.length > 0) {
        return { ...retained.value, freshness: { ...retained.value.freshness, isStale: true } };
      }

      throw error;
    }
  }
}
