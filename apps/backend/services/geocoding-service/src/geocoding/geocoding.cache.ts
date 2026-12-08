import { BoundedTtlCache } from '@weather-news/backend-common';
import type { GeocodingLocation, GeocodingSearchResponse } from '@weather-news/contracts';

import { geocodingCacheConfig } from '../config/geocoding.config';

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
}
