import { describe, expect, it } from 'vitest';

import {
  geocodingCacheConfig,
  geocodingProviderConfig,
  reverseGeocodingProviderConfig,
} from './geocoding.config';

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

  it('gives reverse geocoding its own conservative limits and an identifying agent', () => {
    expect(reverseGeocodingProviderConfig({})).toEqual({
      concurrency: 1,
      pendingLimit: 10,
      minuteBudget: 30,
      hourBudget: 300,
      dayBudget: 1000,
      deadlineMs: 2800,
      minIntervalMs: 1000,
      userAgent: 'weather-news-dashboard/0.1',
      contactConfigured: false,
    });
    expect(
      reverseGeocodingProviderConfig({
        REVERSE_GEOCODING_PROVIDER_BUDGET_MINUTE: '10',
        REVERSE_GEOCODING_USER_AGENT: 'example-dashboard/1.0 (ops@example.com)',
      }),
    ).toMatchObject({ minuteBudget: 10, userAgent: 'example-dashboard/1.0 (ops@example.com)' });
  });

  it('adds the configured contact to the agent and allows a longer request interval', () => {
    expect(
      reverseGeocodingProviderConfig({
        REVERSE_GEOCODING_CONTACT: 'ops@example.com',
        REVERSE_GEOCODING_MIN_INTERVAL_MS: '1500',
      }),
    ).toMatchObject({
      userAgent: 'weather-news-dashboard/0.1 (+ops@example.com)',
      contactConfigured: true,
      minIntervalMs: 1500,
    });
    expect(
      reverseGeocodingProviderConfig({ REVERSE_GEOCODING_CONTACT: 'https://example.com/contact' })
        .userAgent,
    ).toBe('weather-news-dashboard/0.1 (+https://example.com/contact)');
  });

  it.each([
    { REVERSE_GEOCODING_USER_AGENT: '' },
    { REVERSE_GEOCODING_USER_AGENT: 'agent\r\nX-Injected: 1' },
    { REVERSE_GEOCODING_USER_AGENT: ' padded ' },
    { REVERSE_GEOCODING_PROVIDER_CONCURRENCY: '0' },
    { REVERSE_GEOCODING_CONTACT: '' },
    { REVERSE_GEOCODING_CONTACT: 'not a contact' },
    { REVERSE_GEOCODING_CONTACT: 'http://example.com/contact' },
    { REVERSE_GEOCODING_CONTACT: 'ops@example.com)\r\nX: 1' },
    { REVERSE_GEOCODING_MIN_INTERVAL_MS: '999' },
  ])('rejects invalid reverse geocoding settings %j', (env) => {
    expect(() => reverseGeocodingProviderConfig(env)).toThrow();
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
