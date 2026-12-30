import { describe, expect, it } from 'vitest';

import { InvalidResponseError } from '../core/http/decode';
import { decodeWeatherResponse } from './weather-decoders';

const freshness = {
  retrievedAt: '2026-12-09T10:00:00.000Z',
  staleAt: '2026-12-09T10:15:00.000Z',
  isStale: false,
};
const units = {
  temperature: 'celsius',
  windSpeed: 'kilometers-per-hour',
  precipitation: 'millimeters',
  pressure: 'hectopascals',
  visibility: 'kilometers',
  percentage: 'percent',
  windDirection: 'degrees',
  uvIndex: 'uv-index',
  airQualityIndex: 'european-aqi',
  concentration: 'micrograms-per-cubic-meter',
};
const history = [
  { time: '2026-12-09T09:00:00.000Z', pressure: 1013.4 },
  { time: '2026-12-09T10:00:00.000Z', pressure: 1012.8 },
];

function payload(pressureHistory: unknown): Record<string, unknown> {
  return {
    unitSystem: 'metric',
    units,
    location: {
      latitude: 47.5,
      longitude: 19,
      name: 'Budapest',
      country: 'Hungary',
      countryCode: 'HU',
      timezone: 'Europe/Budapest',
    },
    current: {
      status: 'available',
      freshness,
      data: {
        temperature: 4,
        apparentTemperature: 2,
        relativeHumidityPercent: 80,
        dewPoint: 1,
        pressure: 1012.9,
        pressureHistory,
        windSpeed: 10,
        windDirectionDegrees: 200,
        windGust: 20,
        cloudCoverPercent: 75,
        precipitation: 0,
        precipitationIntervalSeconds: 900,
        visibility: 10,
        uvIndex: 0.2,
        weather: { condition: 'overcast', isDay: true, intensity: null },
        observedAt: '2026-12-09T10:15:00.000Z',
      },
    },
    forecast: { status: 'available', freshness, data: [] },
    precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
    airQuality: { status: 'unavailable', reason: 'NO_DATA' },
  };
}

describe('decodeWeatherResponse pressure history', () => {
  it('keeps the reported hourly pressure values with their times', () => {
    const response = decodeWeatherResponse(payload(history), 'weather');

    expect(response.current).toMatchObject({
      status: 'available',
      data: { pressure: 1012.9, pressureHistory: history },
    });
  });

  it('accepts an empty history', () => {
    const response = decodeWeatherResponse(payload([]), 'weather');

    expect(response.current).toMatchObject({ data: { pressureHistory: [] } });
  });

  it.each([
    ['a missing history', undefined],
    ['a history that is not a list', {}],
    ['more than seven values', Array.from({ length: 8 }, () => history[0])],
    ['an invalid time', [{ time: 'yesterday', pressure: 1012 }]],
    ['a negative pressure', [{ time: history[0]?.time, pressure: -1 }]],
    ['a missing pressure', [{ time: history[0]?.time, pressure: null }]],
  ])('rejects %s', (_, pressureHistory) => {
    expect(() => decodeWeatherResponse(payload(pressureHistory), 'weather')).toThrow(
      InvalidResponseError,
    );
  });
});

describe('decodeWeatherResponse preceding day', () => {
  it('decodes the solar events of the local day before the forecast', () => {
    const body = payload([]);
    const response = decodeWeatherResponse(
      {
        ...body,
        precedingDay: {
          status: 'available',
          freshness,
          data: { date: '2026-12-08', sunrise: null, sunset: '2026-12-08T14:50:00.000Z' },
        },
      },
      'weather',
    );

    expect(response.precedingDay).toEqual({
      status: 'available',
      freshness,
      data: { date: '2026-12-08', sunrise: null, sunset: '2026-12-08T14:50:00.000Z' },
    });
  });

  it('rejects a response without the preceding day section', () => {
    const body: Record<string, unknown> = { ...payload([]) };
    delete body['precedingDay'];

    expect(() => decodeWeatherResponse(body, 'weather')).toThrow(InvalidResponseError);
  });
});
