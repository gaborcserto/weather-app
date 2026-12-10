import { Inject, Injectable, Logger } from '@nestjs/common';

import { RequestCoalescer } from '@weather-news/backend-common';
import {
  validateGeocodingSearch,
  type GeocodingSearchRequest,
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
    const cached = this.cache.lookup(key);

    if (cached.status === 'fresh') {
      return Promise.resolve(cached.value);
    }

    return this.pending.run(key, () =>
      this.cache.refresh(key, () => this.provider.search(normalized), this.logger),
    );
  }
}
