import { describe, expect, it } from 'vitest';

import type { DailyForecast } from '@weather-news/contracts';

import { solarPeriod, type SolarInput } from './solar-period';

function day(date: string, sunrise: string | null, sunset: string | null): DailyForecast {
  return {
    date,
    aggregationStart: `${date}T00:00:00.000Z`,
    aggregationEnd: `${date}T23:59:59.000Z`,
    minimumTemperature: null,
    maximumTemperature: null,
    precipitation: null,
    maximumHourlyPrecipitationProbabilityPercent: null,
    weather: { condition: 'clear', isDay: null, intensity: null },
    sunrise,
    sunset,
    maximumUvIndex: null,
  };
}

const days = [
  day('2026-12-09', '2026-12-09T06:00:00.000Z', '2026-12-09T15:00:00.000Z'),
  day('2026-12-10', '2026-12-10T06:10:00.000Z', '2026-12-10T15:00:00.000Z'),
  day('2026-12-11', '2026-12-11T06:20:00.000Z', '2026-12-11T15:00:00.000Z'),
];
const at = (iso: string, date: string, overrides: Partial<SolarInput> = {}): SolarInput => ({
  now: Date.parse(iso),
  date,
  days,
  isDay: null,
  latitude: 47.5,
  ...overrides,
});

describe('solarPeriod', () => {
  it('spans daylight from sunrise to sunset', () => {
    expect(solarPeriod(at('2026-12-10T10:35:00.000Z', '2026-12-10'))).toEqual({
      phase: 'day',
      polar: false,
      start: Date.parse('2026-12-10T06:10:00.000Z'),
      end: Date.parse('2026-12-10T15:00:00.000Z'),
      progress: 265 / 530,
    });
  });

  it('starts the night before sunrise at the previous date’s sunset', () => {
    const period = solarPeriod(at('2026-12-10T03:00:00.000Z', '2026-12-10'));

    expect(period).toMatchObject({
      phase: 'night',
      start: Date.parse('2026-12-09T15:00:00.000Z'),
      end: Date.parse('2026-12-10T06:10:00.000Z'),
    });
    expect(period && !period.polar ? period.progress : null).toBeCloseTo(720 / 910);
  });

  it('ends the night after sunset at the next date’s sunrise', () => {
    expect(solarPeriod(at('2026-12-10T20:00:00.000Z', '2026-12-10'))).toMatchObject({
      phase: 'night',
      start: Date.parse('2026-12-10T15:00:00.000Z'),
      end: Date.parse('2026-12-11T06:20:00.000Z'),
    });
  });

  it('leaves an endpoint outside the forecast unknown without estimating progress', () => {
    expect(solarPeriod(at('2026-12-09T03:00:00.000Z', '2026-12-09'))).toEqual({
      phase: 'night',
      polar: false,
      start: null,
      end: Date.parse('2026-12-09T06:00:00.000Z'),
      progress: null,
    });
    expect(solarPeriod(at('2026-12-11T20:00:00.000Z', '2026-12-11'))).toMatchObject({
      end: null,
      progress: null,
    });
  });

  it('uses the location’s local date, not the UTC date', () => {
    // 23:30 UTC on the 9th is already the 10th in Tokyo, before that date's sunrise.
    expect(solarPeriod(at('2026-12-09T23:30:00.000Z', '2026-12-10'))).toMatchObject({
      phase: 'night',
      end: Date.parse('2026-12-10T06:10:00.000Z'),
    });
  });

  it('reads missing events as polar only beyond 65° and with a known day flag', () => {
    const polar = [day('2026-06-21', null, null)];
    const input = at('2026-06-21T12:00:00.000Z', '2026-06-21', { days: polar, isDay: true });

    expect(solarPeriod({ ...input, latitude: 78.2 })).toEqual({ phase: 'day', polar: true });
    expect(solarPeriod({ ...input, latitude: -78.2, isDay: false })).toEqual({
      phase: 'night',
      polar: true,
    });
    expect(solarPeriod({ ...input, latitude: 47.5 })).toBeNull();
    expect(solarPeriod({ ...input, latitude: 78.2, isDay: null })).toBeNull();
  });

  it('returns null for a date without a forecast entry or with inverted events', () => {
    expect(solarPeriod(at('2026-12-20T10:00:00.000Z', '2026-12-20'))).toBeNull();
    expect(
      solarPeriod({
        ...at('2026-12-09T10:00:00.000Z', '2026-12-09'),
        days: [day('2026-12-09', '2026-12-09T15:00:00.000Z', '2026-12-09T06:00:00.000Z')],
      }),
    ).toBeNull();
  });
});
