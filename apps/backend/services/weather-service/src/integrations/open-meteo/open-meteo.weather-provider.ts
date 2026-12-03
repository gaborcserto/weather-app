import { Injectable, Logger } from '@nestjs/common';
import type { WeatherResponse, WeatherUnavailableReason } from '@weather-news/contracts';
import {
  ConcurrencyLimiter,
  ProviderBudget,
  ProviderBudgetError,
  RetryDeadlineError,
  retry,
} from '@weather-news/backend-common';
import { weatherConfig } from '../../config/weather.config';
import { InvalidWeatherDataError, normalizeWeather } from './open-meteo.normalizer';
import {
  WeatherProviderFailure,
  type WeatherProvider,
  type WeatherProviderRequest,
} from '../../weather/weather.provider';
import { OpenMeteoClient, OpenMeteoProviderError } from './open-meteo.client';

const RETRY_OPTIONS = { maxRetries: 1, baseDelayMs: 200, maxDelayMs: 1000, deadlineMs: 2800 };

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
    try {
      const provider = await retry(
        (signal) =>
          this.limiter.run(async () => {
            this.budget.take();

            try {
              return await this.client.fetchForecast(
                request.latitude,
                request.longitude,
                signal,
                request.unitSystem,
              );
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
      let value: WeatherResponse;

      try {
        value = normalizeWeather({
          provider,
          unitSystem: request.unitSystem,
          location: request,
          retrievedAt: new Date().toISOString(),
          freshnessMs: this.config.ttlMs,
        });
      } catch (error) {
        if (error instanceof InvalidWeatherDataError) {
          throw new OpenMeteoProviderError('INVALID_RESPONSE', 'Invalid weather data');
        }

        throw error;
      }

      return value;
    } catch (error) {
      const reason = weatherFailureReason(error);
      this.logger.warn({
        event: 'weather-provider-failure',
        code: error instanceof OpenMeteoProviderError ? error.code : 'UNKNOWN',
        status: error instanceof OpenMeteoProviderError ? error.status : undefined,
        reason,
      });
      throw new WeatherProviderFailure(reason);
    }
  }
}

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
