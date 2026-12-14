import { Inject, Injectable, Logger } from '@nestjs/common';

import { RequestCoalescer } from '@weather-news/backend-common';
import {
  validateGeocodingReverse,
  type GeocodingReverseRequest,
  type GeocodingReverseResponse,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';

import { geocodingCacheConfig } from '../config/geocoding.config';
import { GeocodingCache } from './geocoding.cache';
import { REVERSE_GEOCODING_PROVIDER, type ReverseGeocodingProvider } from './geocoding.provider';

// Keys are the exact requested coordinates; callers round them so repeated lookups share an entry.
@Injectable()
export class ReverseGeocodingService {
  private readonly config = geocodingCacheConfig();
  private readonly cache = new GeocodingCache(this.config);
  private readonly pending = new RequestCoalescer<GeocodingSearchResponse>(
    this.config.inFlightLimit,
  );
  private readonly logger = new Logger(ReverseGeocodingService.name);

  constructor(
    @Inject(REVERSE_GEOCODING_PROVIDER) private readonly provider: ReverseGeocodingProvider,
  ) {}

  async reverse(request: GeocodingReverseRequest): Promise<GeocodingReverseResponse> {
    const normalized = { ...validateGeocodingReverse(request), requestId: request.requestId };
    const key = JSON.stringify([normalized.latitude, normalized.longitude, normalized.language]);
    const cached = this.cache.lookup(key);
    const result =
      cached.status === 'fresh'
        ? cached.value
        : await this.pending.run(key, () =>
            this.cache.refresh(key, () => this.lookupPlace(normalized), this.logger),
          );

    return { location: result.locations[0] ?? null, freshness: result.freshness };
  }

  private async lookupPlace(request: GeocodingReverseRequest) {
    const location = await this.provider.reverse(request);

    return location ? [location] : [];
  }
}
