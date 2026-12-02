import type { WeatherResponse } from '@weather-news/contracts';
import { BoundedTtlCache } from '@weather-news/backend-common';

export type CacheLookup =
  | { status: 'missing' }
  | { status: 'fresh' | 'expired'; value: WeatherResponse; expiresAt: number };

export class WeatherCache {
  private readonly cache: BoundedTtlCache<WeatherResponse>;

  constructor(
    private readonly ttlMs = 900000,
    private readonly retentionMs = 86400000,
    capacity = 500,
    now: () => number = Date.now,
  ) {
    if (
      ![ttlMs, retentionMs, capacity].every(Number.isSafeInteger) ||
      ttlMs < 1 ||
      retentionMs < ttlMs ||
      capacity < 1
    ) {
      throw new Error('Invalid weather cache configuration');
    }

    this.cache = new BoundedTtlCache(capacity, now);
  }

  get(key: string): CacheLookup {
    const result = this.cache.lookup(key);

    if (result.status === 'missing') {
      return result;
    }

    return { status: result.status, value: result.value, expiresAt: result.expiresAt };
  }

  set(key: string, value: WeatherResponse): void {
    this.cache.set(key, value, this.ttlMs, this.retentionMs);
  }
}
