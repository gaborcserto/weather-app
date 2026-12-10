import {
  ConcurrencyLimiter,
  ProviderBudget,
  ProviderBudgetError,
  ProviderTransportError,
  RetryDeadlineError,
  retry,
} from '@weather-news/backend-common';

import type { ProviderLimits } from '../config/geocoding.config';
import { GeocodingProviderFailure } from '../geocoding/geocoding.provider';
import { RequestSpacer, RequestSpacingError } from './request-spacer';

/** Limits plus an optional minimum interval between the starts of consecutive provider requests. */
export interface GuardLimits extends ProviderLimits {
  readonly minIntervalMs?: number;
}

const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 24 * 60 * 60_000;
/** A request needs this much of its deadline left to complete, so it never starts later than that. */
const MIN_REQUEST_TIME_MS = 1000;

/**
 * Protects one geocoding provider: bounded concurrency and queueing, optional spacing between
 * request starts, a request budget with a rate-limit cooldown, retries of transient failures
 * within a deadline, and translation of transport failures into application-owned geocoding
 * failures. Each adapter owns one guard; its limits apply to this process only.
 */
export class ProviderGuard {
  private readonly limiter: ConcurrencyLimiter;
  private readonly budget: ProviderBudget;
  private readonly spacer: RequestSpacer | undefined;

  constructor(private readonly limits: GuardLimits) {
    this.limiter = new ConcurrencyLimiter(limits.concurrency, limits.pendingLimit);
    this.budget = new ProviderBudget(
      limits.minuteBudget,
      limits.hourBudget,
      limits.dayBudget,
      Date.now,
      'Geocoding provider budget exhausted',
    );
    this.spacer =
      limits.minIntervalMs === undefined ? undefined : new RequestSpacer(limits.minIntervalMs);
  }

  async run<T>(call: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const deadline = Date.now() + this.limits.deadlineMs;

    try {
      return await retry(
        (signal) => this.limiter.run(() => this.attempt(call, signal, deadline), signal),
        isRetryable,
        { deadlineMs: this.limits.deadlineMs },
      );
    } catch (error) {
      throw translateFailure(error);
    }
  }

  private async attempt<T>(
    call: (signal: AbortSignal) => Promise<T>,
    signal: AbortSignal,
    deadline: number,
  ) {
    // Waiting for a start slot is bounded by the request's own deadline; cached results never
    // reach the guard, so only real provider requests are spaced.
    if (this.spacer) {
      await this.spacer.reserve(deadline - Date.now() - MIN_REQUEST_TIME_MS, signal);
    }

    this.budget.take();

    try {
      return await call(signal);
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

function isServerError(error: ProviderTransportError): boolean {
  return (error.status ?? 0) >= 500 && (error.status ?? 0) <= 599;
}

function isRetryable(error: unknown): boolean {
  return (
    error instanceof ProviderTransportError &&
    (error.code === 'NETWORK_ERROR' ||
      error.code === 'TIMEOUT' ||
      (error.code === 'HTTP_ERROR' && isServerError(error)))
  );
}

function isRecoverable(error: ProviderTransportError): boolean {
  return error.code !== 'HTTP_ERROR' || error.status === 429 || isServerError(error);
}

function translateFailure(error: unknown): GeocodingProviderFailure {
  if (error instanceof RetryDeadlineError) {
    return new GeocodingProviderFailure('PROVIDER_TIMEOUT', true);
  }

  if (error instanceof ProviderBudgetError || error instanceof RequestSpacingError) {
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
