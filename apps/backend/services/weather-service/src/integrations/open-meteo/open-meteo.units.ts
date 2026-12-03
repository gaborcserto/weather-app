import type { UnitSystem } from '@weather-news/contracts';

// One international mile is 5280 feet; one conventional inHg is 3386.389 Pa.
const FEET_PER_MILE = 5280;
const METERS_PER_KILOMETER = 1000;
const HECTOPASCALS_PER_INCH_MERCURY = 33.86389;

export function convertVisibility(value: number | null, unitSystem: UnitSystem): number | null {
  if (value === null) {
    return null;
  }

  return value / (unitSystem === 'metric' ? METERS_PER_KILOMETER : FEET_PER_MILE);
}

export function convertPressure(
  hectopascals: number | null,
  unitSystem: UnitSystem,
): number | null {
  if (hectopascals === null) {
    return null;
  }

  return unitSystem === 'metric' ? hectopascals : hectopascals / HECTOPASCALS_PER_INCH_MERCURY;
}
