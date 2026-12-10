import { describe, expect, it } from 'vitest';

import { geocodingCacheConfig, geocodingProviderConfig } from './geocoding.config';

describe('geocodingConfig', () => {
  it('uses independent bounded defaults', () => {
    const config = { ...geocodingCacheConfig({}), ...geocodingProviderConfig({}) };

    expect(config).toMatchObject({
      ttlMs: 86_400_000,
      retentionMs: 604_800_000,
      minuteBudget: 60,
      hourBudget: 1000,
      dayBudget: 4000,
      deadlineMs: 2800,
    });
  });

  it('accepts valid overrides and keeps the deadline below the gateway timeout', () => {
    const config = geocodingProviderConfig({
      TCP_TIMEOUT_MS: '1000',
      GEOCODING_PROVIDER_BUDGET_MINUTE: '20',
    });

    expect(config.deadlineMs).toBe(999);
    expect(config.minuteBudget).toBe(20);
  });

  it.each([
    { GEOCODING_PROVIDER_BUDGET_MINUTE: '601' },
    { GEOCODING_PROVIDER_CONCURRENCY: '0' },
    { GEOCODING_PROVIDER_PENDING: '-1' },
    { TCP_TIMEOUT_MS: '1000', GEOCODING_PROVIDER_DEADLINE_MS: '1000' },
  ])('rejects invalid operational settings', (env) => {
    expect(() => geocodingProviderConfig(env)).toThrow();
  });

  it('rejects cache retention shorter than freshness', () => {
    expect(() =>
      geocodingCacheConfig({
        GEOCODING_CACHE_TTL_MS: '200',
        GEOCODING_CACHE_RETENTION_MS: '100',
      }),
    ).toThrow();
  });
});
