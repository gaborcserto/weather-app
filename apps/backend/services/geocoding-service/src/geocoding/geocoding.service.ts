import { Inject, Injectable, Logger } from '@nestjs/common';

import { RequestCoalescer } from '@weather-news/backend-common';
import {
  validateGeocodingSearch,
  type GeocodingSearchRequest,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';

import { geocodingCacheConfig } from '../config/geocoding.config';
import { GeocodingCache } from './geocoding.cache';
import {
  GEOCODING_PROVIDER,
  GeocodingProviderFailure,
  type GeocodingProvider,
} from './geocoding.provider';

@Injectable()
export class GeocodingService {
  private readonly config = geocodingCacheConfig();
  private readonly cache = new GeocodingCache(this.config);
  private readonly pending = new RequestCoalescer<GeocodingSearchResponse>(
    this.config.inFlightLimit,
  );
  private readonly logger = new Logger(GeocodingService.name);

  constructor(@Inject(GEOCODING_PROVIDER) private readonly provider: GeocodingProvider) {}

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
      if (!(error instanceof GeocodingProviderFailure) || !error.recoverable) {
        throw error;
      }

      this.logger.warn({
        event: 'geocoding-provider-failure',
        code: error.reason,
      });

      const retained = this.cache.lookup(key);

      if (retained.status === 'expired' && retained.value.locations.length > 0) {
        return { ...retained.value, freshness: { ...retained.value.freshness, isStale: true } };
      }

      throw error;
    }
  }
}
