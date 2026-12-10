import { describe, expect, it } from 'vitest';

import { DEFAULT_UNIT_SYSTEM, normalizeUnitSystem, WEATHER_UNIT_PROFILES } from './weather.units';

describe('Weather measurement profiles', () => {
  it('defaults omitted preferences to metric and accepts both systems', () => {
    expect(DEFAULT_UNIT_SYSTEM).toBe('metric');
    expect(normalizeUnitSystem(undefined)).toBe('metric');
    expect(normalizeUnitSystem('metric')).toBe('metric');
    expect(normalizeUnitSystem('imperial')).toBe('imperial');
  });

  it.each([[null], [''], ['Metric'], ['kelvin'], [1], [[]], [{}]])(
    'rejects invalid preference %o',
    (value) => {
      expect(() => normalizeUnitSystem(value)).toThrow('Invalid unit system');
    },
  );

  it('defines the complete measurement profiles', () => {
    expect(WEATHER_UNIT_PROFILES).toEqual({
      metric: {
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
      imperial: {
        temperature: 'fahrenheit',
        windSpeed: 'miles-per-hour',
        precipitation: 'inches',
        pressure: 'inches-of-mercury',
        visibility: 'miles',
        percentage: 'percent',
        windDirection: 'degrees',
        uvIndex: 'uv-index',
        airQualityIndex: 'european-aqi',
        concentration: 'micrograms-per-cubic-meter',
      },
    });
  });
});
