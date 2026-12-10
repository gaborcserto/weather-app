import { Injectable, Logger } from '@nestjs/common';

import {
  ConcurrencyLimiter,
  ProviderBudget,
  ProviderBudgetError,
  RetryDeadlineError,
  retry,
} from '@weather-news/backend-common';
import type {
  AirQuality,
  WeatherResponse,
  WeatherSection,
  WeatherUnavailableReason,
} from '@weather-news/contracts';

import { WEATHER_FRESHNESS_MS, weatherConfig } from '../../config/weather.config';
import {
  WeatherProviderFailure,
  type WeatherProvider,
  type WeatherProviderRequest,
} from '../../weather/weather.provider';
import { normalizeAirQuality } from './open-meteo.air-quality';
import { OpenMeteoClient, OpenMeteoProviderError } from './open-meteo.client';
import {
  type ForecastWeather,
  InvalidWeatherDataError,
  normalizeWeather,
} from './open-meteo.normalizer';

function weatherFailureReason(error: unknown): WeatherUnavailableReason {
  if (error instanceof RetryDeadlineError) {
    return 'PROVIDER_TIMEOUT';
  }

  if (error instanceof ProviderBudgetError) {
    return 'PROVIDER_UNAVAILABLE';
  }

  if (error instanceof OpenMeteoProviderError) {
    if (error.code === 'TIMEOUT') {
      return 'PROVIDER_TIMEOUT';
    }

    if (error.code === 'INVALID_RESPONSE') {
      return 'PROVIDER_INVALID_RESPONSE';
    }

    return 'PROVIDER_UNAVAILABLE';
  }

  return 'INTERNAL_ERROR';
}

function isRetryableProviderError(error: unknown): boolean {
  return (
    error instanceof OpenMeteoProviderError &&
    (['NETWORK_ERROR', 'TIMEOUT'].includes(error.code) ||
      (error.code === 'HTTP_ERROR' && (error.status ?? 0) >= 500 && (error.status ?? 0) <= 599))
  );
}

/**
 * Open-Meteo weather: the forecast request supplies current and daily sections, and a concurrent
 * air quality request enriches them. An air quality failure only makes its own section unavailable.
 */
@Injectable()
export class OpenMeteoWeatherProvider implements WeatherProvider {
  private readonly config = weatherConfig();
  private readonly limiter = new ConcurrencyLimiter(
    this.config.concurrency,
    this.config.pendingLimit,
  );
  private readonly budget = new ProviderBudget(
    this.config.minuteBudget,
    this.config.hourBudget,
    this.config.dayBudget,
  );
  private readonly logger = new Logger(OpenMeteoWeatherProvider.name);

  constructor(private readonly client: OpenMeteoClient) {}

  async getWeather(request: WeatherProviderRequest): Promise<WeatherResponse> {
    const [forecast, airQuality] = await Promise.all([
      this.forecastWeather(request),
      this.airQuality(request),
    ]);

    return { ...forecast, airQuality };
  }

  private async forecastWeather(request: WeatherProviderRequest): Promise<ForecastWeather> {
    try {
      const provider = await this.resilient((signal) =>
        this.client.fetchForecast(request.latitude, request.longitude, signal, request.unitSystem),
      );

      try {
        return normalizeWeather({
          provider,
          unitSystem: request.unitSystem,
          location: request,
          retrievedAt: new Date().toISOString(),
          freshnessMs: WEATHER_FRESHNESS_MS,
        });
      } catch (error) {
        if (error instanceof InvalidWeatherDataError) {
          throw new OpenMeteoProviderError('INVALID_RESPONSE', 'Invalid weather data');
        }

        throw error;
      }
    } catch (error) {
      throw new WeatherProviderFailure(this.logFailure('weather-provider-failure', error));
    }
  }

  private async airQuality(request: WeatherProviderRequest): Promise<WeatherSection<AirQuality>> {
    try {
      const provider = await this.resilient((signal) =>
        this.client.fetchAirQuality(request.latitude, request.longitude, signal),
      );

      return normalizeAirQuality({
        provider,
        retrievedAt: new Date().toISOString(),
        freshnessMs: WEATHER_FRESHNESS_MS,
      });
    } catch (error) {
      return {
        status: 'unavailable',
        reason: this.logFailure('air-quality-provider-failure', error),
      };
    }
  }

  /** One deadline-bounded, retried, budgeted and concurrency-limited provider operation. */
  private resilient<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    return retry(
      (signal) =>
        this.limiter.run(async () => {
          this.budget.take();

          try {
            return await operation(signal);
          } catch (error) {
            if (error instanceof OpenMeteoProviderError && error.status === 429) {
              this.budget.cooldown(error.retryAfterMs ?? 60000);
            }

            throw error;
          }
        }, signal),
      isRetryableProviderError,
      { deadlineMs: this.config.deadlineMs },
    );
  }

  private logFailure(event: string, error: unknown): WeatherUnavailableReason {
    const reason = weatherFailureReason(error);

    this.logger.warn({
      event,
      code: error instanceof OpenMeteoProviderError ? error.code : 'UNKNOWN',
      status: error instanceof OpenMeteoProviderError ? error.status : undefined,
      reason,
    });

    return reason;
  }
}
