import type { PressureSample } from '@weather-news/contracts';

const HOUR_MS = 3_600_000;

/** The tendency compares the latest hourly value with the value this many hours earlier. */
export const PRESSURE_TREND_HOURS = 3;
/** The recent history drawn as a sparkline ends at the latest hourly value. */
export const PRESSURE_HISTORY_HOURS = 6;
/**
 * A three-hour change smaller than this, in hPa, is stable. It is this application's threshold:
 * about the change a barometer reading needs before forecasters speak of a rising or falling trend.
 */
export const STABLE_PRESSURE_CHANGE = 1;

export type PressureTendency = 'rising' | 'stable' | 'falling';

export interface PressureTrend {
  readonly tendency: PressureTendency;
  /** Change over PRESSURE_TREND_HOURS in hPa, at the provider's 0.1 hPa resolution. */
  readonly change: number;
}

/** One hourly value on the history's own scale. */
export interface PressurePoint {
  /** Position from the start (0) to the end (1) of the PRESSURE_HISTORY_HOURS window. */
  readonly share: number;
  readonly pressure: number;
}

interface TimedPressure {
  readonly time: number;
  readonly pressure: number;
}

/**
 * Samples at or before the observation in time order, ending with the latest one. History is only
 * current when its latest hour lies within an hour of the observation; older history is outdated
 * and yields nothing, so no trend is ever drawn from stale values.
 */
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

/**
 * The tendency over the last PRESSURE_TREND_HOURS: the latest hourly value against the value
 * reported for exactly that many hours earlier. Both must be reported; nothing is interpolated.
 */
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

/**
 * The values of the last PRESSURE_HISTORY_HOURS up to the latest hourly value, placed by their
 * actual times; an unreported hour stays a gap in the spacing rather than an estimate.
 */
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
