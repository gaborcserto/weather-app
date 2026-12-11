import { describe, expect, it } from 'vitest';

import type { PressureSample } from '@weather-news/contracts';

import { pressureTrend, recentPressure, STABLE_PRESSURE_CHANGE } from './pressure-trend';

const OBSERVED = '2026-12-09T10:15:00.000Z';

/** Hourly samples ending at 10:00 UTC, one value per hour, oldest first. */
function hourly(values: readonly (number | null)[], lastHour = 10): PressureSample[] {
  return values.flatMap((pressure, index) => {
    const hour = lastHour - (values.length - 1 - index);

    return pressure === null
      ? []
      : [{ time: `2026-12-09T${String(hour).padStart(2, '0')}:00:00.000Z`, pressure }];
  });
}

describe('pressureTrend', () => {
  it.each([
    ['rising', [1010, 1010.5, 1011, 1011.5, 1012.2], 1.7],
    ['falling', [1016, 1015, 1014.2, 1012.9, 1011.2], -3.8],
    ['stable', [1012, 1012.4, 1012.2, 1012.5, 1012.9], 0.5],
  ] as const)(
    'reads a %s tendency from the latest value and three hours earlier',
    (tendency, values, change) => {
      expect(pressureTrend(hourly(values), OBSERVED)).toEqual({ tendency, change });
    },
  );

  it('treats a change of exactly the threshold as a trend and anything smaller as stable', () => {
    expect(pressureTrend(hourly([1012, 1012, 1012, 1013]), OBSERVED)).toEqual({
      tendency: 'rising',
      change: STABLE_PRESSURE_CHANGE,
    });
    expect(pressureTrend(hourly([1012, 1012, 1012, 1011.1]), OBSERVED)).toEqual({
      tendency: 'stable',
      change: -0.9,
    });
  });

  it('rounds away floating-point noise and never reports a negative zero', () => {
    const steady = pressureTrend(hourly([1012.4, 1013, 1012.9, 1012.4]), OBSERVED);
    const tiny = pressureTrend(hourly([1012.43, 1013, 1012.9, 1012.4]), OBSERVED);

    expect(steady).toEqual({ tendency: 'stable', change: 0 });
    expect(Object.is(tiny?.change, -0)).toBe(false);
    expect(tiny?.change).toBe(0);
  });

  it('pairs values by their actual timestamps, whatever the order they arrive in', () => {
    const shuffled = [...hourly([1016, 1015, 1014.2, 1012.9, 1011.2])].reverse();

    expect(pressureTrend(shuffled, OBSERVED)).toEqual({ tendency: 'falling', change: -3.8 });
  });

  it('reports no trend when the value three hours before the latest is missing', () => {
    expect(pressureTrend(hourly([1016, null, 1014.2, 1012.9, 1011.2]), OBSERVED)).toBeNull();
  });

  it('never compares values that are not exactly three hours apart', () => {
    const offset = hourly([1016, 1013.5]).map((sample, index) =>
      index === 0 ? { ...sample, time: '2026-12-09T07:30:00.000Z' } : sample,
    );

    expect(pressureTrend(offset, OBSERVED)).toBeNull();
  });

  it.each([
    ['empty history', [], OBSERVED],
    ['history older than an hour', hourly([1016, 1015, 1014, 1013], 8), OBSERVED],
    ['only values after the observation', hourly([1016, 1015, 1014, 1013], 12), OBSERVED],
    ['an invalid observation time', hourly([1016, 1015, 1014, 1013]), 'not a time'],
  ])('reports no trend for %s', (_, history, observedAt) => {
    expect(pressureTrend(history, observedAt)).toBeNull();
  });

  it('ignores values after the observation and uses the latest one before it', () => {
    const history = [...hourly([1016, 1015, 1014, 1013]), ...hourly([990], 11)];

    expect(pressureTrend(history, OBSERVED)).toEqual({ tendency: 'falling', change: -3 });
  });
});

describe('recentPressure', () => {
  it('places six hours of values by time, ending at the latest', () => {
    const points = recentPressure(hourly([1, 2, 3, 4, 5, 6, 7].map((n) => 1010 + n)), OBSERVED);

    expect(points.map(({ share }) => share)).toEqual([0, 1, 2, 3, 4, 5, 6].map((n) => n / 6));
    expect(points.map(({ pressure }) => pressure)).toEqual([
      1011, 1012, 1013, 1014, 1015, 1016, 1017,
    ]);
  });

  it('keeps an unreported hour as a wider step instead of an estimated point', () => {
    const points = recentPressure(hourly([1011, 1012, null, 1014]), OBSERVED);

    expect(points.map(({ share }) => share)).toEqual([0.5, 4 / 6, 1]);
  });

  it('drops values older than the six-hour window', () => {
    expect(
      recentPressure(hourly([1, 2, 3, 4, 5, 6, 7, 8].map((n) => 1010 + n)), OBSERVED),
    ).toHaveLength(7);
  });

  it('returns nothing for outdated history', () => {
    expect(recentPressure(hourly([1011, 1012, 1013], 8), OBSERVED)).toEqual([]);
  });
});
