import { Inject, Injectable, Logger } from '@nestjs/common';

import { RequestCoalescer } from '@weather-news/backend-common';
import {
  normalizeUnitSystem,
  type WeatherLocationRequest,
  type WeatherResponse,
  type WeatherUnavailableReason,
} from '@weather-news/contracts';

import { WeatherCache } from './weather.cache';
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

@Injectable()
export class WeatherService {
  private readonly cache: WeatherCache;
  private readonly inFlight = new RequestCoalescer<WeatherResponse>(MAX_IN_FLIGHT_REQUESTS);
  private readonly logger = new Logger(WeatherService.name);

  constructor(@Inject(WEATHER_PROVIDER) private readonly provider: WeatherProvider) {
    this.cache = new WeatherCache();
  }

  async getWeather(request: WeatherRequest, requestId?: string): Promise<WeatherResponse> {
    validateRequest(request);

    const normalized = { ...request, unitSystem: normalizeUnitSystem(request.unitSystem) };
    const key = cacheKey(normalized);
    const cached = this.cache.get(key);

    if (cached.status === 'fresh') {
      return cached.value;
    }

    return this.inFlight.run(key, () => this.load(normalized, requestId));
  }

  private async load(
    request: WeatherProviderRequest,
    requestId?: string,
  ): Promise<WeatherResponse> {
    try {
      const value = await this.provider.getWeather(request);
      const merged = this.cache.set(cacheKey(request), value);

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

      const stale = this.cache.get(cacheKey(request));

      if (stale.status !== 'missing') {
        const value = this.cache.fallback(stale.value, reason);

        if (value.current.status === 'available' || value.forecast.status === 'available') {
          return value;
        }
      }

      throw new WeatherUnavailableError(reason);
    }
  }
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
