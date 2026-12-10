import { describe, expect, it } from 'vitest';

import { WeatherCache } from './weather.cache';
import { response } from './weather.test-fixture';

const START_TIME = Date.parse('2026-01-01T00:00:00Z');
const FRESHNESS_MS = 15 * 60_000;
const CURRENT_MAX_AGE_MS = 6 * 60 * 60_000;
const FORECAST_MAX_AGE_MS = 24 * 60 * 60_000;
const PROVIDER_FAILURE = { status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' } as const;

describe('WeatherCache', () => {
  it('expires a complete response at the freshness boundary', () => {
    let now = START_TIME;
    const cache = new WeatherCache(FRESHNESS_MS, 2, () => now);

    cache.set('budapest', response);
    now = START_TIME + FRESHNESS_MS - 1;
    expect(cache.get('budapest')).toMatchObject({ status: 'fresh', value: response });

    now = START_TIME + FRESHNESS_MS;
    expect(cache.get('budapest').status).toBe('expired');
  });

  it('retains current weather for less than six hours and forecast for less than 24 hours', () => {
    let now = START_TIME;
    const cache = new WeatherCache(FRESHNESS_MS, 2, () => now);

    cache.set('budapest', response);
    now = START_TIME + CURRENT_MAX_AGE_MS - 1;
    expect(cache.fallback(response, PROVIDER_FAILURE.reason).current.status).toBe('available');

    now = START_TIME + CURRENT_MAX_AGE_MS;
    expect(cache.fallback(response, PROVIDER_FAILURE.reason)).toMatchObject({
      current: PROVIDER_FAILURE,
      forecast: { status: 'available', freshness: { isStale: true } },
    });

    now = START_TIME + FORECAST_MAX_AGE_MS - 1;
    expect(cache.get('budapest').status).toBe('expired');
    expect(cache.fallback(response, PROVIDER_FAILURE.reason).forecast.status).toBe('available');

    now = START_TIME + FORECAST_MAX_AGE_MS;
    expect(cache.get('budapest').status).toBe('missing');
    expect(cache.fallback(response, PROVIDER_FAILURE.reason).forecast).toEqual(PROVIDER_FAILURE);
  });

  it('evicts the least recently used entry at capacity', () => {
    const cache = new WeatherCache(FRESHNESS_MS, 2, () => START_TIME);

    cache.set('a', response);
    cache.set('b', response);
    cache.get('a');
    cache.set('c', response);

    expect(cache.get('b').status).toBe('missing');
    expect(cache.get('a').status).toBe('fresh');
    expect(cache.get('c').status).toBe('fresh');
  });

  it('marks incomplete refreshes expired without extending retained section timestamps', () => {
    let now = START_TIME;
    const cache = new WeatherCache(FRESHNESS_MS, 2, () => now);

    cache.set('a', response);
    now += FRESHNESS_MS;
    const result = cache.set('a', { ...response, forecast: PROVIDER_FAILURE });

    expect(result.forecast).toMatchObject({
      status: 'available',
      freshness: { retrievedAt: '2026-01-01T00:00:00.000Z', isStale: true },
    });
    expect(cache.get('a').status).toBe('expired');

    now = START_TIME + FORECAST_MAX_AGE_MS;
    expect(cache.set('a', { ...response, forecast: PROVIDER_FAILURE }).forecast).toEqual(
      PROVIDER_FAILURE,
    );
  });

  it('retains air quality independently without marking the entry incomplete', () => {
    let now = START_TIME;
    const cache = new WeatherCache(FRESHNESS_MS, 2, () => now);
    const freshness = {
      retrievedAt: '2026-01-01T00:00:00.000Z',
      staleAt: '2026-01-01T00:15:00.000Z',
      isStale: false,
    };
    const withAirQuality = {
      ...response,
      airQuality: {
        status: 'available',
        freshness,
        data: {
          europeanAqi: 30,
          pm2_5: 8,
          pm10: 12,
          nitrogenDioxide: null,
          ozone: null,
          observedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    } as const;

    cache.set('a', withAirQuality);
    now += FRESHNESS_MS;
    const refreshed = cache.set('a', { ...response, airQuality: PROVIDER_FAILURE });

    expect(refreshed.airQuality).toMatchObject({
      status: 'available',
      freshness: { isStale: true },
    });
    expect(cache.get('a').status).toBe('fresh');

    now = START_TIME + CURRENT_MAX_AGE_MS;
    expect(cache.set('a', { ...response, airQuality: PROVIDER_FAILURE }).airQuality).toEqual(
      PROVIDER_FAILURE,
    );
  });
});
