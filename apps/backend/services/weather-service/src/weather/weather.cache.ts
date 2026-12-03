import type {
  CurrentWeather,
  DailyForecast,
  WeatherResponse,
  WeatherSection,
} from '@weather-news/contracts';
import { BoundedTtlCache } from '@weather-news/backend-common';

export type CacheLookup =
  { status: 'missing' } | { status: 'fresh' | 'expired'; value: WeatherResponse };

type SectionEntry<T> = { section: WeatherSection<T>; expiresAt: number; retainedUntil: number };
type Entry = {
  value: WeatherResponse;
  current: SectionEntry<CurrentWeather>;
  forecast: SectionEntry<DailyForecast[]>;
  incomplete: boolean;
};

export class WeatherCache {
  private readonly cache: BoundedTtlCache<Entry>;

  constructor(
    private readonly ttlMs = 900000,
    private readonly retentionMs = 86400000,
    capacity = 500,
    private readonly now: () => number = Date.now,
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

    const entry = result.value;
    const now = this.now();
    const current = retained(entry.current, now);
    const forecast = retained(entry.forecast, now);
    const expiresAt = Math.min(entry.current.expiresAt, entry.forecast.expiresAt);

    return {
      status: !entry.incomplete && now < expiresAt ? 'fresh' : 'expired',
      value:
        !entry.incomplete && now < expiresAt ? entry.value : { ...entry.value, current, forecast },
    };
  }

  set(key: string, value: WeatherResponse): void {
    const previous = this.cache.lookup(key);
    const now = this.now();
    const old = previous.status === 'missing' ? undefined : previous.value;
    const current = update(value.current, old?.current, now, this.ttlMs, this.retentionMs);
    const forecast = update(value.forecast, old?.forecast, now, this.ttlMs, this.retentionMs);
    const retention = Math.max(current.retainedUntil, forecast.retainedUntil) - now;
    if (retention <= 0) {
      return;
    }

    this.cache.set(
      key,
      {
        value,
        current,
        forecast,
        incomplete:
          value.current.status === 'unavailable' || value.forecast.status === 'unavailable',
      },
      Math.min(this.ttlMs, retention),
      retention,
    );
  }
}

function update<T>(
  section: WeatherSection<T>,
  old: SectionEntry<T> | undefined,
  now: number,
  ttl: number,
  retention: number,
): SectionEntry<T> {
  if (section.status === 'available') {
    return { section, expiresAt: now + ttl, retainedUntil: now + retention };
  }

  if (old && old.section.status === 'available' && now < old.retainedUntil) {
    return old;
  }

  return { section, expiresAt: now, retainedUntil: now };
}

function retained<T>(entry: SectionEntry<T>, now: number): WeatherSection<T> {
  return now < entry.retainedUntil ? entry.section : { status: 'unavailable', reason: 'NO_DATA' };
}
