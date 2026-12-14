import type { PressureSample, UnitSystem } from '@weather-news/contracts';

import { convertPressure } from './open-meteo.units';

export const PRESSURE_HISTORY_HOURS = 6;

const SECONDS_PER_HOUR = 3600;

// The window spans one hour more than the history so it covers every hour whatever the zone's
// alignment. Out-of-order times make the history unreliable, so none is returned.
export function pressureHistory(
  hourly: unknown,
  currentTime: number,
  unitSystem: UnitSystem,
): PressureSample[] {
  if (!hourly || typeof hourly !== 'object' || Array.isArray(hourly)) {
    return [];
  }

  const { time: times, pressure_msl: values }: Record<string, unknown> = Object.fromEntries(
    Object.entries(hourly),
  );

  if (!Array.isArray(times) || !Array.isArray(values) || values.length !== times.length) {
    return [];
  }

  const earliest = currentTime - (PRESSURE_HISTORY_HOURS + 1) * SECONDS_PER_HOUR;
  const window = times.flatMap((time: unknown, index) =>
    typeof time === 'number' && time > earliest && time <= currentTime
      ? [{ time, value: values[index] }]
      : [],
  );

  const ascending = window.every(
    ({ time }, index) => time > (window[index - 1]?.time ?? Number.NEGATIVE_INFINITY),
  );

  if (!ascending) {
    return [];
  }

  return window.flatMap(({ time, value }) => {
    const pressure =
      typeof value === 'number' && Number.isFinite(value)
        ? convertPressure(value, unitSystem)
        : null;

    return pressure === null ? [] : [{ time: new Date(time * 1000).toISOString(), pressure }];
  });
}
