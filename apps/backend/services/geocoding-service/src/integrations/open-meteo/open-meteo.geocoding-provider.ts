import { Injectable } from '@nestjs/common';

import {
  ConcurrencyLimiter,
  ProviderBudget,
  ProviderBudgetError,
  ProviderTransportError,
  RetryDeadlineError,
  retry,
} from '@weather-news/backend-common';
import type { GeocodingSearchRequest, GeocodingLocation } from '@weather-news/contracts';

import { geocodingConfig } from '../../config/geocoding.config';
import {
  GeocodingProviderFailure,
  type GeocodingProvider,
} from '../../geocoding/geocoding.provider';
import { OpenMeteoGeocodingClient } from './open-meteo.client';

const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 24 * 60 * 60_000;

@Injectable()
export class OpenMeteoGeocodingProvider implements GeocodingProvider {
  private readonly config = geocodingConfig();
  private readonly limiter: ConcurrencyLimiter;
  private readonly budget: ProviderBudget;

  constructor(private readonly client: OpenMeteoGeocodingClient) {
    this.limiter = new ConcurrencyLimiter(this.config.concurrency, this.config.pendingLimit);
    this.budget = new ProviderBudget(
      this.config.minuteBudget,
      this.config.hourBudget,
      this.config.dayBudget,
      Date.now,
      'Geocoding provider budget exhausted',
    );
  }

  async search(request: GeocodingSearchRequest): Promise<GeocodingLocation[]> {
    try {
      return await retry(
        (signal) => this.limiter.run(() => this.execute(request, signal), signal),
        isRetryable,
        {
          maxRetries: 1,
          baseDelayMs: 200,
          maxDelayMs: 1000,
          deadlineMs: this.config.deadlineMs,
        },
      );
    } catch (error) {
      throw translateFailure(error);
    }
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

function isRecoverable(error: unknown): boolean {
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

function translateFailure(error: unknown): GeocodingProviderFailure {
  if (error instanceof RetryDeadlineError) {
    return new GeocodingProviderFailure('PROVIDER_TIMEOUT', true);
  }

  if (error instanceof ProviderBudgetError) {
    return new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true);
  }

  if (error instanceof ProviderTransportError) {
    if (error.code === 'INVALID_RESPONSE') {
      return new GeocodingProviderFailure('PROVIDER_INVALID_RESPONSE', isRecoverable(error));
    }

    if (error.code === 'TIMEOUT') {
      return new GeocodingProviderFailure('PROVIDER_TIMEOUT', isRecoverable(error));
    }

    return new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', isRecoverable(error));
  }

  return new GeocodingProviderFailure('INTERNAL_ERROR', false);
}
