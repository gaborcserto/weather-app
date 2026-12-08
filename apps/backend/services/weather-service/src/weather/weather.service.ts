import { Inject, Injectable, Logger } from '@nestjs/common';

import { RequestCoalescer } from '@weather-news/backend-common';
import {
  normalizeUnitSystem,
  type WeatherLocationRequest,
  type WeatherResponse,
  type WeatherSection,
  type WeatherUnavailableReason,
} from '@weather-news/contracts';

import { weatherConfig } from '../config/weather.config';
import { WeatherCache, type CacheLookup } from './weather.cache';
import {
  WEATHER_PROVIDER,
  WeatherProviderFailure,
  type WeatherProvider,
  type WeatherProviderRequest,
} from './weather.provider';

export type WeatherRequest = WeatherLocationRequest;

export class WeatherUnavailableError extends Error {
  constructor(readonly reason: WeatherUnavailableReason) {
    super('Weather unavailable');
  }
}

const MAX_IN_FLIGHT_REQUESTS = 500;
const MAX_STALE_AGE_MS = 6 * 60 * 60_000;
const MAX_FORECAST_STALE_AGE_MS = 24 * 60 * 60_000;

@Injectable()
export class WeatherService {
  private readonly cache: WeatherCache;
  private readonly inFlight = new RequestCoalescer<WeatherResponse>(MAX_IN_FLIGHT_REQUESTS);
  private readonly config = weatherConfig();
  private readonly logger = new Logger(WeatherService.name);

  constructor(@Inject(WEATHER_PROVIDER) private readonly provider: WeatherProvider) {
    this.cache = new WeatherCache(this.config.ttlMs, this.config.retentionMs, this.config.capacity);
  }

  async getWeather(request: WeatherRequest, requestId?: string): Promise<WeatherResponse> {
    validateRequest(request);
    const normalized = { ...request, unitSystem: normalizeUnitSystem(request.unitSystem) };
    const key = cacheKey(normalized);
    const cached = this.cache.get(key);

    if (cached.status === 'fresh') {
      return cached.value;
    }

    return this.inFlight.run(key, () => this.load(normalized, cached, requestId));
  }

  private async load(
    request: WeatherProviderRequest,
    stale: CacheLookup,
    requestId?: string,
  ): Promise<WeatherResponse> {
    try {
      const value = await this.provider.getWeather(request);

      this.cache.set(cacheKey(request), value);

      if (stale.status === 'missing') {
        if (value.current.status === 'unavailable' && value.forecast.status === 'unavailable') {
          throw new WeatherProviderFailure(value.current.reason);
        }

        return value;
      }

      const now = Date.now();

      const merged: WeatherResponse = {
        ...value,
        current:
          value.current.status === 'available'
            ? value.current
            : retainedSection(stale.value.current, now, MAX_STALE_AGE_MS, value.current.reason),
        forecast:
          value.forecast.status === 'available'
            ? value.forecast
            : retainedSection(
                stale.value.forecast,
                now,
                MAX_FORECAST_STALE_AGE_MS,
                value.forecast.reason,
              ),
      };

      if (merged.current.status === 'unavailable' && merged.forecast.status === 'unavailable') {
        throw new WeatherProviderFailure(merged.current.reason);
      }

      return merged;
    } catch (error) {
      const reason = error instanceof WeatherProviderFailure ? error.reason : 'INTERNAL_ERROR';
      this.logger.warn({
        event: 'weather-provider-failure',
        requestId:
          typeof requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(requestId)
            ? requestId
            : undefined,
        reason,
      });

      if (stale.status === 'expired') {
        const value = stale.value;
        const now = Date.now();
        const current = retainedSection(value.current, now, MAX_STALE_AGE_MS, reason);
        const forecast = retainedSection(value.forecast, now, MAX_FORECAST_STALE_AGE_MS, reason);

        if (current.status === 'available' || forecast.status === 'available') {
          return { ...value, current, forecast };
        }
      }

      throw new WeatherUnavailableError(reason);
    }
  }
}

function retainedSection<T>(
  section: WeatherSection<T>,
  now: number,
  maxAgeMs: number,
  reason: WeatherUnavailableReason,
): WeatherSection<T> {
  if (section.status === 'available') {
    const age = now - Date.parse(section.freshness.retrievedAt);
    if (age >= 0 && age < maxAgeMs) {
      return {
        ...section,
        freshness: { ...section.freshness, isStale: now >= Date.parse(section.freshness.staleAt) },
      };
    }
  }

  return {
    status: 'unavailable',
    reason,
  };
}

function validateRequest(request: WeatherRequest): void {
  if (
    !request ||
    !Number.isFinite(request.latitude) ||
    request.latitude < -90 ||
    request.latitude > 90 ||
    !Number.isFinite(request.longitude) ||
    request.longitude < -180 ||
    request.longitude > 180 ||
    !request.name ||
    !request.countryCode ||
    !request.country
  ) {
    throw new Error('Invalid weather request');
  }
}

function cacheKey(request: WeatherRequest): string {
  return JSON.stringify([
    request.latitude.toFixed(5),
    request.longitude.toFixed(5),
    request.name,
    request.countryCode,
    request.country,
    normalizeUnitSystem(request.unitSystem),
    'forecast-14d-v1',
  ]);
}
