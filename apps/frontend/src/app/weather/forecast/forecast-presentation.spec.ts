import { describe, expect, it } from 'vitest';

import type { WeatherResponse } from '@weather-news/contracts';

import { en } from '../../i18n/messages.en';
import { hu } from '../../i18n/messages.hu';
import { forecastDays } from './forecast-presentation';

const freshness = {
  retrievedAt: '2026-12-09T10:00:00Z',
  staleAt: '2026-12-09T10:15:00Z',
  isStale: false,
};

function weather(forecast: WeatherResponse['forecast']): WeatherResponse {
  return {
    unitSystem: 'metric',
    units: {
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
    },
    location: {
      name: 'Example',
      country: 'Example',
      countryCode: 'XX',
      latitude: 0,
      longitude: 0,
      timezone: 'UTC',
    },
    current: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
    airQuality: { status: 'unavailable', reason: 'NO_DATA' },
    forecast,
  };
}

const day = {
  date: '2026-12-10',
  aggregationStart: freshness.retrievedAt,
  aggregationEnd: freshness.staleAt,
  minimumTemperature: -0.4,
  maximumTemperature: 10,
  precipitation: 2.4,
  maximumHourlyPrecipitationProbabilityPercent: 70,
  weather: { condition: 'snow' as const, isDay: null, intensity: null },
  sunrise: null,
  sunset: null,
  maximumUvIndex: null,
};

describe('forecastDays', () => {
  it('formats the calendar date as given, converts only temperatures and avoids negative zero', () => {
    const [result] = forecastDays(
      weather({ status: 'available', freshness, data: [day] }),
      'c',
      'en',
      en,
    );

    expect(result).toEqual({
      date: '2026-12-10',
      label: 'Thu',
      dateLabel: 'Dec 10',
      icon: 'snow',
      condition: en.conditionSnow,
      maximum: 10,
      minimum: 0,
      precipitation: 2.4,
      probability: 70,
    });
    expect(Object.is(result?.minimum, -0)).toBe(false);
  });

  it('converts to Fahrenheit and localizes labels', () => {
    const [result] = forecastDays(
      weather({ status: 'available', freshness, data: [day] }),
      'f',
      'hu',
      hu,
    );

    expect(result?.maximum).toBe(50);
    expect(result?.precipitation).toBe(2.4);
    expect(result?.condition).toBe(hu.conditionSnow);
    expect(result?.label).toBe(
      new Intl.DateTimeFormat('hu', { weekday: 'short', timeZone: 'UTC' }).format(
        Date.parse('2026-12-10T12:00:00Z'),
      ),
    );
  });

  it('keeps missing values null and returns nothing for an unavailable forecast', () => {
    const [result] = forecastDays(
      weather({
        status: 'available',
        freshness,
        data: [{ ...day, maximumTemperature: null, precipitation: null }],
      }),
      'c',
      'en',
      en,
    );

    expect(result?.maximum).toBeNull();
    expect(result?.precipitation).toBeNull();
    expect(
      forecastDays(weather({ status: 'unavailable', reason: 'PROVIDER_TIMEOUT' }), 'c', 'en', en),
    ).toEqual([]);
  });
});
