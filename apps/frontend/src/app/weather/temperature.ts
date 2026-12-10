import { Injectable, signal } from '@angular/core';

export type TemperatureUnit = 'c' | 'f';

/**
 * The single authoritative temperature-unit preference. Weather is always requested in metric
 * units; only temperatures are converted for presentation, so other measurements keep their units.
 */
@Injectable({ providedIn: 'root' })
export class TemperatureUnitPreference {
  readonly unit = signal<TemperatureUnit>('c');
}

export function celsiusTo(unit: TemperatureUnit, celsius: number): number {
  return unit === 'f' ? (celsius * 9) / 5 + 32 : celsius;
}

/** Rounded display value such as "12°" or "−3°", or null when the measurement is missing. */
export function formatTemperature(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string,
): string | null {
  if (celsius === null || !Number.isFinite(celsius)) {
    return null;
  }

  const value = Math.round(celsiusTo(unit, celsius));
  // Normalize negative zero so rounding near freezing does not render "-0°".
  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    value === 0 ? 0 : value,
  );

  return `${formatted}°`;
}
