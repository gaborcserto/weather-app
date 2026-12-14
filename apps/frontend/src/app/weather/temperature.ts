import { Injectable, signal } from '@angular/core';

import type { NumberReading } from '../core/machine-readable';

export type TemperatureUnit = 'c' | 'f';

// Weather is always requested in metric; only temperatures are converted for presentation.
@Injectable({ providedIn: 'root' })
export class TemperatureUnitPreference {
  readonly unit = signal<TemperatureUnit>('c');
}

export function celsiusTo(unit: TemperatureUnit, celsius: number): number {
  return unit === 'f' ? (celsius * 9) / 5 + 32 : celsius;
}

function roundedTemperature(celsius: number | null, unit: TemperatureUnit): number | null {
  if (celsius === null || !Number.isFinite(celsius)) {
    return null;
  }

  const value = Math.round(celsiusTo(unit, celsius));

  // Normalize negative zero so rounding near freezing does not render "-0°".
  return value === 0 ? 0 : value;
}

export function formatTemperature(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string,
): string | null {
  const value = roundedTemperature(celsius, unit);

  if (value === null) {
    return null;
  }

  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);

  return `${formatted}°`;
}

export function temperatureReading(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string,
): NumberReading | null {
  const value = roundedTemperature(celsius, unit);
  const text = formatTemperature(celsius, unit, locale);

  return value === null || text === null ? null : { text, value: String(value) };
}
