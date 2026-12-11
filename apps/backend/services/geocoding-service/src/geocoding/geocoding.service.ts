import { Inject, Injectable, Logger } from '@nestjs/common';

import { RequestCoalescer } from '@weather-news/backend-common';
import {
  validateGeocodingLookup,
  validateGeocodingSearch,
  type GeocodingLookupRequest,
  type GeocodingLookupResponse,
  type GeocodingSearchRequest,
  type GeocodingLocation,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';

import { geocodingCacheConfig } from '../config/geocoding.config';
import { GeocodingCache } from './geocoding.cache';
import { GEOCODING_PROVIDER, type GeocodingProvider } from './geocoding.provider';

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

    return this.cached(key, () => this.provider.search(normalized));
  }

  /**
   * Names a known place in one language. Lookups share the search cache, coalescing and provider
   * limits; their keys include the ID and language, so languages never share an entry.
   */
  async lookup(request: GeocodingLookupRequest): Promise<GeocodingLookupResponse> {
    const normalized = { ...validateGeocodingLookup(request), requestId: request.requestId };
    const key = JSON.stringify(['id', normalized.id, normalized.language]);
    const { locations, freshness } = await this.cached(key, async () => {
      const location = await this.provider.lookup(normalized);

      return location ? [location] : [];
    });

    return { location: locations[0] ?? null, freshness };
  }

  private cached(
    key: string,
    load: () => Promise<GeocodingLocation[]>,
  ): Promise<GeocodingSearchResponse> {
    const cached = this.cache.lookup(key);

    if (cached.status === 'fresh') {
      return Promise.resolve(cached.value);
    }

    return this.pending.run(key, () => this.cache.refresh(key, load, this.logger));
  }
}
