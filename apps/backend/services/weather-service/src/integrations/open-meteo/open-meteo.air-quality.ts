import type { AirQuality, WeatherSection } from '@weather-news/contracts';

import { createFreshness, InvalidWeatherDataError, validTimestamp } from './open-meteo.normalizer';
import type { OpenMeteoAirQualityResponse } from './open-meteo.types';

/** Provider field, its expected unit metadata and the application field it maps to. */
const FIELDS = [
  ['european_aqi', 'EAQI', 'europeanAqi'],
  ['pm2_5', 'μg/m³', 'pm2_5'],
  ['pm10', 'μg/m³', 'pm10'],
  ['nitrogen_dioxide', 'μg/m³', 'nitrogenDioxide'],
  ['ozone', 'μg/m³', 'ozone'],
] as const;

/** Generous physical ceilings that reject corrupt values without clipping real pollution events. */
const MAXIMUM_INDEX = 1000;
const MAXIMUM_CONCENTRATION = 10_000;

type Measurements = Omit<AirQuality, 'observedAt'>;

export interface NormalizeAirQualityInput {
  provider: OpenMeteoAirQualityResponse;
  retrievedAt: string;
  freshnessMs: number;
}

function providerRecord(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidWeatherDataError(message);
  }

  return Object.fromEntries(Object.entries(value));
}

function measurement(value: unknown, maximum: number): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > maximum) {
    throw new InvalidWeatherDataError('Invalid air quality measurement');
  }

  return value;
}

function measurements(
  current: Record<string, unknown>,
  units: Record<string, unknown>,
): Measurements {
  const result: Measurements = {
    europeanAqi: null,
    pm2_5: null,
    pm10: null,
    nitrogenDioxide: null,
    ozone: null,
  };

  for (const [field, unit, target] of FIELDS) {
    const value = measurement(
      current[field],
      field === 'european_aqi' ? MAXIMUM_INDEX : MAXIMUM_CONCENTRATION,
    );

    if (value !== null && units[field] !== unit) {
      throw new InvalidWeatherDataError('Incompatible air quality unit');
    }

    result[target] = value;
  }

  return result;
}

/**
 * Validates Open-Meteo's current air quality and maps it to the application model. Invalid data
 * makes only this section unavailable; a response without any measurement is reported as NO_DATA.
 */
export function normalizeAirQuality(input: NormalizeAirQualityInput): WeatherSection<AirQuality> {
  try {
    const current = providerRecord(input.provider.current, 'Invalid air quality data');
    const units = providerRecord(input.provider.current_units, 'Invalid air quality units');

    if (!validTimestamp(current.time)) {
      throw new InvalidWeatherDataError('Invalid air quality time');
    }

    const values = measurements(current, units);

    if (Object.values(values).every((value) => value === null)) {
      return { status: 'unavailable', reason: 'NO_DATA' };
    }

    return {
      status: 'available',
      data: { ...values, observedAt: new Date(current.time * 1000).toISOString() },
      freshness: createFreshness(input),
    };
  } catch (error) {
    if (!(error instanceof InvalidWeatherDataError)) {
      throw error;
    }

    return { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' };
  }
}
