import {
  ConcurrencyLimiter,
  ProviderBudget,
  ProviderBudgetError,
  ProviderTransportError,
  RetryDeadlineError,
  retry,
} from '@weather-news/backend-common';
import type { GeocodingSearchRequest, GeocodingLocation } from '@weather-news/contracts';
import { geocodingConfig } from '../config/geocoding.config';
import { OpenMeteoGeocodingClient } from '../integrations/open-meteo/open-meteo.client';

type Config = ReturnType<typeof geocodingConfig>;
const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 24 * 60 * 60_000;

export class GeocodingProvider {
  private readonly limiter: ConcurrencyLimiter;
  private readonly budget: ProviderBudget;

  constructor(
    private readonly client: OpenMeteoGeocodingClient,
    private readonly config: Config,
  ) {
    this.limiter = new ConcurrencyLimiter(config.concurrency, config.pendingLimit);
    this.budget = new ProviderBudget(
      config.minuteBudget,
      config.hourBudget,
      config.dayBudget,
      Date.now,
      'Geocoding provider budget exhausted',
    );
  }

  search(request: GeocodingSearchRequest): Promise<GeocodingLocation[]> {
    return retry(
      (signal) => this.limiter.run(() => this.execute(request, signal), signal),
      isRetryable,
      {
        maxRetries: 1,
        baseDelayMs: 200,
        maxDelayMs: 1000,
        deadlineMs: this.config.deadlineMs,
      },
    );
  }

  private async execute(
    request: GeocodingSearchRequest,
    signal: AbortSignal,
  ): Promise<GeocodingLocation[]> {
    this.budget.take();

    try {
      return await this.client.search(request.query, request.language, request.limit, signal);
    } catch (error) {
      if (error instanceof ProviderTransportError && error.status === 429) {
        const delay = Math.min(
          MAX_COOLDOWN_MS,
          Math.max(DEFAULT_COOLDOWN_MS, error.retryAfterMs ?? DEFAULT_COOLDOWN_MS),
        );

        this.budget.cooldown(delay);
      }

      throw error;
    }
  }
}

function isRetryable(error: unknown): boolean {
  return (
    error instanceof ProviderTransportError &&
    (error.code === 'NETWORK_ERROR' ||
      error.code === 'TIMEOUT' ||
      (error.code === 'HTTP_ERROR' && (error.status ?? 0) >= 500 && (error.status ?? 0) <= 599))
  );
}

export function isRecoverable(error: unknown): boolean {
  if (error instanceof ProviderBudgetError || error instanceof RetryDeadlineError) {
    return true;
  }

  return (
    error instanceof ProviderTransportError &&
    (error.code !== 'HTTP_ERROR' ||
      error.status === 429 ||
      ((error.status ?? 0) >= 500 && (error.status ?? 0) <= 599))
  );
}
