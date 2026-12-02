import type { WeatherResponse } from '@weather-news/contracts';
import { WeatherCache } from './weather.cache';

const response: WeatherResponse = {
  location: {
    name: 'Budapest',
    country: 'Hungary',
    countryCode: 'HU',
    latitude: 47.5,
    longitude: 19,
    timezone: 'Europe/Budapest',
  },
  current: {
    temperatureC: 12,
    apparentTemperatureC: null,
    relativeHumidityPercent: null,
    dewPointC: null,
    pressureHpa: null,
    windSpeedKmh: null,
    windDirectionDegrees: null,
    windGustKmh: null,
    cloudCoverPercent: null,
    precipitationMm: null,
    visibilityMeters: null,
    weather: { condition: 'overcast', isDay: true, providerCode: 3 },
    observedAt: '2026-01-01T00:00:00.000Z',
  },
  daily: [],
  freshness: {
    retrievedAt: '2026-01-01T00:00:00.000Z',
    staleAt: '2026-01-01T00:15:00.000Z',
    isStale: false,
  },
};

describe('WeatherCache', () => {
  it('distinguishes missing, fresh and expired entries while retaining then cleaning expired data', () => {
    let now = 100;
    const cache = new WeatherCache(10, 30, 2, () => now);

    expect(cache.get('budapest').status).toBe('missing');

    cache.set('budapest', response);

    expect(cache.get('budapest')).toMatchObject({ status: 'fresh', value: response });

    now = 110;
    expect(cache.get('budapest')).toMatchObject({ status: 'expired', value: response });

    now = 130;
    expect(cache.get('budapest').status).toBe('missing');
  });

  it('evicts the least recently used entry at capacity', () => {
    const cache = new WeatherCache(100, 200, 2, () => 1);

    cache.set('a', response);
    cache.set('b', response);
    cache.get('a');
    cache.set('c', response);

    expect(cache.get('b').status).toBe('missing');
    expect(cache.get('a').status).toBe('fresh');
    expect(cache.get('c').status).toBe('fresh');
  });
});
