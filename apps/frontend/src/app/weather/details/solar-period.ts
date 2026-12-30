import type { DailyForecast } from '@weather-news/contracts';

// A forecast day or the preceding day: only the local date and its solar events matter here.
export type SolarEventDay = Pick<DailyForecast, 'date' | 'sunrise' | 'sunset'>;

// Epoch milliseconds; null when the provider did not report an event, which is never estimated.
export type SolarPeriod =
  | {
      readonly phase: 'day' | 'night';
      readonly polar: false;
      readonly start: number | null;
      readonly end: number | null;
      readonly progress: number | null;
    }
  | { readonly phase: 'day' | 'night'; readonly polar: true };

export interface SolarInput {
  readonly now: number;
  readonly date: string;
  readonly days: readonly SolarEventDay[];
  readonly isDay: boolean | null;
  readonly latitude: number;
}

interface SolarEvents {
  readonly sunrise: number;
  readonly sunset: number;
}

// Refraction can show the sun slightly inside the polar circles (about 66.6°), so missing events
// count as polar only from 65°; closer to the equator they mean missing data.
const POLAR_LATITUDE = 65;

function instant(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }

  const parsed = Date.parse(value);

  return Number.isFinite(parsed) ? parsed : null;
}

function events(day: SolarEventDay | undefined): SolarEvents | null {
  const sunrise = instant(day?.sunrise);
  const sunset = instant(day?.sunset);

  return sunrise !== null && sunset !== null && sunset > sunrise ? { sunrise, sunset } : null;
}

function shiftDate(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);

  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function adjacentEvent(
  days: readonly SolarEventDay[],
  date: string,
  field: 'sunrise' | 'sunset',
): number | null {
  return instant(days.find((day) => day.date === date)?.[field]);
}

function period(start: number | null, end: number | null, now: number, phase: 'day' | 'night') {
  const progress =
    start !== null && end !== null && end > start
      ? Math.min(1, Math.max(0, (now - start) / (end - start)))
      : null;

  return { phase, polar: false, start, end, progress } as const;
}

function polarPeriod(input: SolarInput): SolarPeriod | null {
  if (Math.abs(input.latitude) < POLAR_LATITUDE || input.isDay === null) {
    return null;
  }

  return { phase: input.isDay ? 'day' : 'night', polar: true };
}

export function solarPeriod(input: SolarInput): SolarPeriod | null {
  const { now, date, days } = input;
  const day = days.find((entry) => entry.date === date);

  if (!day) {
    return null;
  }

  const today = events(day);

  if (!today) {
    return polarPeriod(input);
  }

  if (now < today.sunrise) {
    const previousSunset = adjacentEvent(days, shiftDate(date, -1), 'sunset');

    return period(previousSunset, today.sunrise, now, 'night');
  }

  if (now < today.sunset) {
    return period(today.sunrise, today.sunset, now, 'day');
  }

  const nextSunrise = adjacentEvent(days, shiftDate(date, 1), 'sunrise');

  return period(today.sunset, nextSunrise, now, 'night');
}
