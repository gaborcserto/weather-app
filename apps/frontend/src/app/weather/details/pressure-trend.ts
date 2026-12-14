import type { PressureSample } from '@weather-news/contracts';

const HOUR_MS = 3_600_000;

export const PRESSURE_TREND_HOURS = 3;
export const PRESSURE_HISTORY_HOURS = 6;
// Application threshold: about the change before forecasters speak of a rising or falling trend.
export const STABLE_PRESSURE_CHANGE = 1;

export type PressureTendency = 'rising' | 'stable' | 'falling';

export interface PressureTrend {
  readonly tendency: PressureTendency;
  // At the provider's 0.1 hPa resolution.
  readonly change: number;
}

export interface PressurePoint {
  readonly share: number;
  readonly pressure: number;
}

interface TimedPressure {
  readonly time: number;
  readonly pressure: number;
}

// History counts only when its latest hour lies within an hour of the observation, so no trend is
// drawn from stale values.
function currentHistory(history: readonly PressureSample[], observedAt: string): TimedPressure[] {
  const observed = Date.parse(observedAt);
  const samples = history
    .map(({ time, pressure }) => ({ time: Date.parse(time), pressure }))
    .filter(({ time, pressure }) => Number.isFinite(time) && Number.isFinite(pressure))
    .filter(({ time }) => time <= observed)
    .sort((first, second) => first.time - second.time);
  const latest = samples.at(-1);

  return latest && observed - latest.time < HOUR_MS ? samples : [];
}

// Both values must be reported; nothing is interpolated.
export function pressureTrend(
  history: readonly PressureSample[],
  observedAt: string,
): PressureTrend | null {
  const samples = currentHistory(history, observedAt);
  const latest = samples.at(-1);
  const earlier =
    latest && samples.find(({ time }) => time === latest.time - PRESSURE_TREND_HOURS * HOUR_MS);

  if (!latest || !earlier) {
    return null;
  }

  // Rounding to the provider's resolution removes float noise; `|| 0` turns -0 into 0.
  const change = Math.round((latest.pressure - earlier.pressure) * 10) / 10 || 0;
  const tendency =
    Math.abs(change) < STABLE_PRESSURE_CHANGE ? 'stable' : change > 0 ? 'rising' : 'falling';

  return { tendency, change };
}

export function recentPressure(
  history: readonly PressureSample[],
  observedAt: string,
): PressurePoint[] {
  const samples = currentHistory(history, observedAt);
  const span = PRESSURE_HISTORY_HOURS * HOUR_MS;
  const start = (samples.at(-1)?.time ?? 0) - span;

  return samples
    .filter(({ time }) => time >= start)
    .map(({ time, pressure }) => ({ share: (time - start) / span, pressure }));
}
