import { describe, expect, it } from 'vitest';

import { forecast, location } from './open-meteo.integration-fixture';
import { normalizeWeather } from './open-meteo.normalizer';
import { pressureHistory } from './open-meteo.pressure-history';
import type { OpenMeteoForecastResponse } from './open-meteo.types';

const HOUR = 3600;
/** 2026-03-28T12:00:00Z, the last full hour of the history. */
const LAST_HOUR = 1_774_699_200;
/** The current observation is on the provider's 15-minute grid, half an hour after it. */
const CURRENT = LAST_HOUR + 1800;
/** Hourly times from seven hours before the last full hour up to the next hour. */
const TIMES = Array.from({ length: 9 }, (_, index) => LAST_HOUR + (index - 7) * HOUR);
const VALUES = [1009.5, 1010, 1010.4, 1011.2, 1012, 1012.6, 1013.1, 1013.4, 1013.9];

function iso(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

describe('pressureHistory', () => {
  it('keeps the six hours before and including the last full hour, oldest first', () => {
    const history = pressureHistory({ time: TIMES, pressure_msl: VALUES }, CURRENT, 'metric');

    expect(history).toEqual(
      TIMES.slice(1, 8).map((time, index) => ({ time: iso(time), pressure: VALUES[index + 1] })),
    );
  });

  it('includes the current hour when the observation is on the hour', () => {
    const history = pressureHistory({ time: TIMES, pressure_msl: VALUES }, LAST_HOUR, 'metric');

    expect(history.at(-1)).toEqual({ time: iso(LAST_HOUR), pressure: 1013.4 });
    expect(history).toHaveLength(7);
  });

  it('omits hours without a value and keeps the actual timestamps of the others', () => {
    const values = VALUES.map((value, index) => (index === 4 || index === 7 ? null : value));
    const history = pressureHistory({ time: TIMES, pressure_msl: values }, CURRENT, 'metric');

    expect(history.map(({ time }) => time)).toEqual(
      [1, 2, 3, 5, 6].map((index) => iso(TIMES[index] ?? 0)),
    );
  });

  it('converts to inches of mercury for the imperial profile', () => {
    const history = pressureHistory(
      { time: [LAST_HOUR], pressure_msl: [1013.25] },
      CURRENT,
      'imperial',
    );

    expect(history[0]?.pressure).toBeCloseTo(29.9213, 3);
  });

  it.each([
    ['no hourly data', null],
    ['no pressure series', { time: TIMES }],
    ['a pressure series of another length', { time: TIMES, pressure_msl: VALUES.slice(1) }],
    ['hourly times out of order', { time: [...TIMES].reverse(), pressure_msl: VALUES }],
    ['only hours after the observation', { time: [LAST_HOUR + HOUR], pressure_msl: [1013] }],
  ])('returns no history for %s', (_, hourly) => {
    expect(pressureHistory(hourly, CURRENT, 'metric')).toEqual([]);
  });
});

describe('normalizeWeather pressure history', () => {
  const provider = {
    ...forecast,
    current: { ...forecast.current, time: CURRENT, pressure_msl: 1013.6 },
    hourly_units: { ...forecast.hourly_units, pressure_msl: 'hPa' },
    hourly: {
      time: TIMES,
      visibility: TIMES.map(() => null),
      dew_point_2m: TIMES.map(() => null),
      pressure_msl: VALUES,
    },
  };

  function normalize(overrides: Partial<OpenMeteoForecastResponse> = {}) {
    return normalizeWeather({
      provider: { ...provider, ...overrides },
      location,
      retrievedAt: iso(CURRENT),
      freshnessMs: 900_000,
    });
  }

  it('reports the hourly mean sea-level pressure beside the current mean sea-level pressure', () => {
    const result = normalize();

    expect(result.current).toMatchObject({
      status: 'available',
      data: { pressure: 1013.6, pressureHistory: expect.any(Array) },
    });
    expect(result.current.status === 'available' && result.current.data.pressureHistory).toEqual(
      TIMES.slice(1, 8).map((time, index) => ({ time: iso(time), pressure: VALUES[index + 1] })),
    );
  });

  it('reports an empty history when the provider sends no hourly pressure', () => {
    const { pressure_msl: _, ...hourly } = provider.hourly;
    const result = normalize({ hourly });

    expect(result.current).toMatchObject({ status: 'available', data: { pressureHistory: [] } });
  });

  it.each([
    ['another pressure unit', { hourly_units: { ...provider.hourly_units, pressure_msl: 'kPa' } }],
    [
      'a negative pressure',
      { hourly: { ...provider.hourly, pressure_msl: [-1, ...VALUES.slice(1)] } },
    ],
    [
      'a non-numeric pressure',
      { hourly: { ...provider.hourly, pressure_msl: ['1013', ...VALUES.slice(1)] } },
    ],
  ])('rejects the current section for %s', (_, overrides) => {
    const result = normalize(overrides);

    expect(result.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.forecast.status).toBe('available');
  });
});
