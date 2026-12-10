import type { Logger } from '@nestjs/common';

import { BoundedTtlCache } from '@weather-news/backend-common';
import type { GeocodingLocation, GeocodingSearchResponse } from '@weather-news/contracts';

import { geocodingCacheConfig } from '../config/geocoding.config';
import { GeocodingProviderFailure } from './geocoding.provider';

type CacheConfig = Pick<
  ReturnType<typeof geocodingCacheConfig>,
  'capacity' | 'ttlMs' | 'retentionMs' | 'negativeTtlMs'
>;

export class GeocodingCache {
  private readonly cache: BoundedTtlCache<GeocodingSearchResponse>;

  constructor(private readonly config: CacheConfig) {
    this.cache = new BoundedTtlCache(config.capacity);
  }

  lookup(key: string) {
    return this.cache.lookup(key);
  }

  store(key: string, locations: GeocodingLocation[]): GeocodingSearchResponse {
    const now = Date.now();
    const ttl = locations.length ? this.config.ttlMs : this.config.negativeTtlMs;
    const retention = locations.length ? this.config.retentionMs : ttl;

    const value: GeocodingSearchResponse = {
      locations,
      freshness: {
        retrievedAt: new Date(now).toISOString(),
        staleAt: new Date(now + ttl).toISOString(),
        isStale: false,
      },
    };

    this.cache.set(key, value, ttl, retention);

    return value;
  }

  /**
   * Loads and caches fresh locations. After a recoverable provider failure, retained positive
   * results are returned as stale with their original timestamps; otherwise the failure is
   * rethrown, and failures are never cached as empty results.
   */
  async refresh(
    key: string,
    load: () => Promise<GeocodingLocation[]>,
    logger: Logger,
  ): Promise<GeocodingSearchResponse> {
    try {
      return this.store(key, await load());
    } catch (error) {
      if (!(error instanceof GeocodingProviderFailure) || !error.recoverable) {
        throw error;
      }

      logger.warn({ event: 'geocoding-provider-failure', code: error.reason });

      const retained = this.lookup(key);

      if (retained.status === 'expired' && retained.value.locations.length > 0) {
        return { ...retained.value, freshness: { ...retained.value.freshness, isStale: true } };
      }

      throw error;
    }
  }
}
