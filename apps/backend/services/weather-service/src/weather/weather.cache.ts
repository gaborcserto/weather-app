import { BoundedTtlCache } from '@weather-news/backend-common';
import type {
  WeatherResponse,
  WeatherSection,
  WeatherUnavailableReason,
} from '@weather-news/contracts';

import { WEATHER_FRESHNESS_MS } from '../config/weather.config';

const CURRENT_MAX_AGE = 6 * 60 * 60_000;
const FORECAST_MAX_AGE = 24 * 60 * 60_000;

type Entry = { value: WeatherResponse; incomplete: boolean };

export class WeatherCache {
  private readonly cache: BoundedTtlCache<Entry>;

  constructor(
    private readonly ttlMs = WEATHER_FRESHNESS_MS,
    capacity = 500,
    private readonly now: () => number = Date.now,
  ) {
    this.cache = new BoundedTtlCache(capacity, now);
  }

  get(key: string) {
    const entry = this.cache.lookup(key);

    if (entry.status === 'missing') {
      return entry;
    }

    return {
      status:
        entry.status === 'fresh' && !entry.value.incomplete
          ? ('fresh' as const)
          : ('expired' as const),
      value: entry.value.value,
    };
  }

  set(key: string, value: WeatherResponse): WeatherResponse {
    const previous = this.get(key);
    const now = this.now();
    const incomplete =
      value.current.status === 'unavailable' || value.forecast.status === 'unavailable';
    const merged =
      previous.status === 'missing' || !incomplete
        ? value
        : {
            ...value,
            current:
              value.current.status === 'available'
                ? value.current
                : retained(previous.value.current, now, CURRENT_MAX_AGE, value.current.reason),
            forecast:
              value.forecast.status === 'available'
                ? value.forecast
                : retained(previous.value.forecast, now, FORECAST_MAX_AGE, value.forecast.reason),
          };
    const retention = Math.max(
      remaining(merged.current, now, CURRENT_MAX_AGE),
      remaining(merged.forecast, now, FORECAST_MAX_AGE),
      incomplete ? 0 : this.ttlMs,
    );

    if (retention > 0) {
      this.cache.set(key, { value: merged, incomplete }, incomplete ? 0 : this.ttlMs, retention);
    } else {
      this.cache.delete(key);
    }

    return merged;
  }

  fallback(value: WeatherResponse, reason: WeatherUnavailableReason): WeatherResponse {
    const now = this.now();

    return {
      ...value,
      current: retained(value.current, now, CURRENT_MAX_AGE, reason),
      forecast: retained(value.forecast, now, FORECAST_MAX_AGE, reason),
    };
  }
}

function remaining<T>(section: WeatherSection<T>, now: number, maxAge: number): number {
  if (section.status !== 'available') {
    return 0;
  }

  const age = now - Date.parse(section.freshness.retrievedAt);

  return age >= 0 ? Math.max(0, maxAge - age) : 0;
}

function retained<T>(
  section: WeatherSection<T>,
  now: number,
  maxAge: number,
  reason: WeatherUnavailableReason,
): WeatherSection<T> {
  if (remaining(section, now, maxAge) > 0 && section.status === 'available') {
    return {
      ...section,
      freshness: { ...section.freshness, isStale: now >= Date.parse(section.freshness.staleAt) },
    };
  }

  return { status: 'unavailable', reason };
}
