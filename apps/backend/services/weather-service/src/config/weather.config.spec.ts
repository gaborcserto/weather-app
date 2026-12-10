import { describe, expect, it } from 'vitest';

import { openMeteoConfig, weatherConfig } from './weather.config';

describe('weatherConfig', () => {
  it('uses the existing defaults and permits a zero-length pending queue', () => {
    expect(weatherConfig({ WEATHER_PROVIDER_PENDING: '0' })).toEqual({
      concurrency: 4,
      pendingLimit: 0,
      minuteBudget: 60,
      hourBudget: 1000,
      dayBudget: 4000,
      deadlineMs: 2800,
    });
  });

  it('requires the weather deadline to fit within the TCP timeout and budgets to be bounded', () => {
    expect(() => weatherConfig({ WEATHER_PROVIDER_DEADLINE_MS: '3000' })).toThrow(
      'shorter than gateway timeout',
    );
    expect(() => weatherConfig({ WEATHER_PROVIDER_BUDGET_DAY: '10001' })).toThrow(
      'Invalid weather service limits',
    );
    expect(() => weatherConfig({ WEATHER_PROVIDER_PENDING: '1.5' })).toThrow(
      'Invalid WEATHER_PROVIDER_PENDING',
    );
  });

  it('rejects invalid limits', () => {
    expect(() => weatherConfig({ WEATHER_PROVIDER_CONCURRENCY: '0' })).toThrow(
      'Invalid WEATHER_PROVIDER_CONCURRENCY',
    );
    expect(() => weatherConfig({ WEATHER_PROVIDER_PENDING: '-1' })).toThrow(
      'Invalid WEATHER_PROVIDER_PENDING',
    );
  });
});

describe('openMeteoConfig', () => {
  it('preserves option precedence and validates timeout and protocol', () => {
    expect(
      openMeteoConfig(
        { baseUrl: 'https://example.test/', timeoutMs: 50 },
        { OPEN_METEO_TIMEOUT_MS: '100' },
      ),
    ).toEqual({
      baseUrl: 'https://example.test',
      airQualityBaseUrl: 'https://air-quality-api.open-meteo.com/v1/air-quality',
      timeoutMs: 50,
    });
    expect(() => openMeteoConfig({}, { OPEN_METEO_TIMEOUT_MS: '0' })).toThrow(
      'Invalid OPEN_METEO_TIMEOUT_MS',
    );
    expect(() => openMeteoConfig({ baseUrl: 'http://example.test' }, {})).toThrow(
      'Open-Meteo base URL must use HTTPS',
    );
    expect(() =>
      openMeteoConfig({}, { OPEN_METEO_AIR_QUALITY_BASE_URL: 'http://air.example.test' }),
    ).toThrow('Open-Meteo base URL must use HTTPS');
    expect(
      openMeteoConfig({}, { OPEN_METEO_AIR_QUALITY_BASE_URL: 'https://air.example.test/' })
        .airQualityBaseUrl,
    ).toBe('https://air.example.test');
  });
});
