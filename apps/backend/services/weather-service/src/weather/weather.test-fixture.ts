import { WEATHER_UNIT_PROFILES, type WeatherResponse } from '@weather-news/contracts';

export const response: WeatherResponse = {
  unitSystem: 'metric',
  units: WEATHER_UNIT_PROFILES.metric,
  location: {
    name: 'Budapest',
    country: 'Hungary',
    countryCode: 'HU',
    latitude: 47.5,
    longitude: 19,
    timezone: 'Europe/Budapest',
  },
  current: {
    status: 'available',
    data: {
      temperature: 12,
      apparentTemperature: null,
      relativeHumidityPercent: null,
      dewPoint: null,
      pressure: null,
      pressureHistory: [],
      windSpeed: null,
      windDirectionDegrees: null,
      windGust: null,
      cloudCoverPercent: null,
      precipitation: null,
      precipitationIntervalSeconds: null,
      visibility: null,
      uvIndex: null,
      weather: { condition: 'overcast', intensity: null, isDay: true },
      observedAt: '2026-01-01T00:00:00.000Z',
    },
    freshness: {
      retrievedAt: '2026-01-01T00:00:00.000Z',
      staleAt: '2026-01-01T00:15:00.000Z',
      isStale: false,
    },
  },
  forecast: {
    status: 'available',
    data: [],
    freshness: {
      retrievedAt: '2026-01-01T00:00:00.000Z',
      staleAt: '2026-01-01T00:15:00.000Z',
      isStale: false,
    },
  },
  precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
  airQuality: { status: 'unavailable', reason: 'NO_DATA' },
};

export const request = {
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 47.5,
  longitude: 19,
};
