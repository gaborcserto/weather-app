import { Injectable, Logger } from '@nestjs/common';
import type { WeatherLocationRequest, WeatherResult } from '@weather-news/contracts';
import { ConcurrencyLimiter, RequestCoalescer, retry } from '@weather-news/backend-common';
import { weatherConfig } from '../config/weather.config';
import {
  OpenMeteoClient,
  OpenMeteoProviderError,
} from '../integrations/open-meteo/open-meteo.client';
import { OpenMeteoBudget } from '../integrations/open-meteo/open-meteo.budget';
import { normalizeWeather } from './weather.normalizer';
import { WeatherCache, type CacheLookup } from './weather.cache';

export type WeatherRequest = WeatherLocationRequest;

const MAX_IN_FLIGHT_REQUESTS = 500;
const MAX_STALE_AGE_MS = 6 * 60 * 60_000;
const RETRY_OPTIONS = { maxRetries: 1, baseDelayMs: 200, maxDelayMs: 1000, deadlineMs: 2800 };

@Injectable()
export class WeatherService {
  private readonly cache: WeatherCache;
  private readonly inFlight = new RequestCoalescer<WeatherResult>(MAX_IN_FLIGHT_REQUESTS);
  private readonly config = weatherConfig();
  private readonly limiter = new ConcurrencyLimiter(
    this.config.concurrency,
    this.config.pendingLimit,
  );
  private readonly budget = new OpenMeteoBudget(
    this.config.minuteBudget,
    this.config.hourBudget,
    this.config.dayBudget,
  );
  private readonly logger = new Logger(WeatherService.name);

  constructor(private readonly provider: OpenMeteoClient) {
    this.cache = new WeatherCache(this.config.ttlMs, this.config.retentionMs, this.config.capacity);
  }

  async getWeather(request: WeatherRequest): Promise<WeatherResult> {
    validateRequest(request);
    const key = cacheKey(request);
    const cached = this.cache.get(key);

    if (cached.status === 'fresh') {
      return cached.value;
    }

    return this.inFlight.run(key, () => this.load(request, cached));
  }

  private async load(request: WeatherRequest, stale: CacheLookup): Promise<WeatherResult> {
    try {
      const provider = await retry(
        (signal) =>
          this.limiter.run(async () => {
            this.budget.take();
            try {
              return await this.provider.fetchForecast(request.latitude, request.longitude, signal);
            } catch (error) {
              if (error instanceof OpenMeteoProviderError && error.status === 429) {
                this.budget.cooldown(error.retryAfterMs ?? 60000);
              }
              throw error;
            }
          }, signal),
        isRetryableProviderError,
        { ...RETRY_OPTIONS, deadlineMs: this.config.deadlineMs },
      );
      const value = normalizeWeather({
        provider,
        location: request,
        retrievedAt: new Date().toISOString(),
        freshnessMs: this.config.ttlMs,
      });
      this.cache.set(cacheKey(request), value);
      return value;
    } catch (error) {
      this.logger.warn({
        event: 'weather-provider-failure',
        code: error instanceof OpenMeteoProviderError ? error.code : 'UNKNOWN',
      });

      if (stale.status === 'expired') {
        const value = stale.value;
        const currentFreshness = value.currentFreshness ?? value.freshness;
        const forecastFreshness = value.forecastFreshness ?? value.freshness;
        const now = Date.now();
        const currentAge = now - Date.parse(currentFreshness.retrievedAt);
        const forecastAge = now - Date.parse(forecastFreshness.retrievedAt);
        const currentAvailable = currentAge >= 0 && currentAge < MAX_STALE_AGE_MS;
        const forecastAvailable = forecastAge >= 0 && forecastAge < 24 * 60 * 60_000;
        const currentState = {
          ...currentFreshness,
          isStale: now >= Date.parse(currentFreshness.staleAt),
        };
        const forecastState = {
          ...forecastFreshness,
          isStale: now >= Date.parse(forecastFreshness.staleAt),
        };

        if (currentAvailable && forecastAvailable) {
          return {
            ...value,
            freshness: currentState,
            currentFreshness: currentState,
            forecastFreshness: forecastState,
          };
        }
        if (forecastAvailable) {
          const freshness = forecastState;
          return {
            location: value.location,
            current: null,
            currentStatus: 'unavailable',
            daily: value.daily,
            freshness,
            forecastFreshness: freshness,
          };
        }
        if (currentAvailable) {
          return {
            ...value,
            daily: [],
            forecastStatus: 'unavailable',
            freshness: currentState,
            currentFreshness: currentState,
          };
        }
      }

      throw error;
    }
  }
}

function isRetryableProviderError(error: unknown): boolean {
  return (
    error instanceof OpenMeteoProviderError &&
    (['NETWORK_ERROR', 'TIMEOUT'].includes(error.code) ||
      (error.code === 'HTTP_ERROR' && (error.status ?? 0) >= 500 && (error.status ?? 0) <= 599))
  );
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
    'forecast-14d-v1',
  ]);
}
