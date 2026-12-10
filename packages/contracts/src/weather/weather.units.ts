export const UNIT_SYSTEMS = ['metric', 'imperial'] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export interface WeatherUnitProfile {
  readonly temperature: 'celsius' | 'fahrenheit';
  readonly windSpeed: 'kilometers-per-hour' | 'miles-per-hour';
  readonly precipitation: 'millimeters' | 'inches';
  readonly pressure: 'hectopascals' | 'inches-of-mercury';
  readonly visibility: 'kilometers' | 'miles';
  readonly percentage: 'percent';
  readonly windDirection: 'degrees';
  readonly uvIndex: 'uv-index';
  readonly airQualityIndex: 'european-aqi';
  readonly concentration: 'micrograms-per-cubic-meter';
}

export const DEFAULT_UNIT_SYSTEM: UnitSystem = 'metric';

export const WEATHER_UNIT_PROFILES: Readonly<Record<UnitSystem, WeatherUnitProfile>> = {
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
};

export function normalizeUnitSystem(value: unknown): UnitSystem {
  if (value === undefined) {
    return DEFAULT_UNIT_SYSTEM;
  }

  if (value === 'metric' || value === 'imperial') {
    return value;
  }

  throw new Error('Invalid unit system');
}
