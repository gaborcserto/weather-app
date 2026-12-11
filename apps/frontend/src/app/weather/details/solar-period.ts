import type { DailyForecast } from '@weather-news/contracts';

/**
 * The daylight or night interval that contains an instant. Endpoints are reported solar events in
 * milliseconds since the epoch, or null when the provider did not report them; nothing is
 * estimated. `progress` is the elapsed share of the interval and exists only when both endpoints
 * are known. Polar periods have no events on the local date.
 */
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
  /** The location's local date (YYYY-MM-DD) that `now` falls on. */
  readonly date: string;
  readonly days: readonly DailyForecast[];
  /** The provider's day/night flag for the current observation, or null when unknown. */
  readonly isDay: boolean | null;
  readonly latitude: number;
}

interface SolarEvents {
  readonly sunrise: number;
  readonly sunset: number;
}

/**
 * Polar day and night occur only beyond the polar circles (about 66.6°). Refraction lets the sun
 * appear slightly further from the poles, so missing events are read as polar only from 65°;
 * closer to the equator they mean the data is missing.
 */
const POLAR_LATITUDE = 65;

function instant(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }

  const parsed = Date.parse(value);

  return Number.isFinite(parsed) ? parsed : null;
}

/** A day's sunrise and sunset when both are valid and in order; null otherwise. */
function events(day: DailyForecast | undefined): SolarEvents | null {
  const sunrise = instant(day?.sunrise);
  const sunset = instant(day?.sunset);

  return sunrise !== null && sunset !== null && sunset > sunrise ? { sunrise, sunset } : null;
}

/** The calendar date a number of days from a YYYY-MM-DD date. */
function shiftDate(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);

  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** One reported event of the forecast entry for a neighbouring date, the far end of a night. */
function adjacentEvent(
  days: readonly DailyForecast[],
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

/** A polar period from the provider's day flag, only where polar days and nights can occur. */
function polarPeriod(input: SolarInput): SolarPeriod | null {
  if (Math.abs(input.latitude) < POLAR_LATITUDE || input.isDay === null) {
    return null;
  }

  return { phase: input.isDay ? 'day' : 'night', polar: true };
}

/**
 * The daylight or night period around `now` for the location's local date. A night before
 * sunrise starts at the previous date's sunset and a night after sunset ends at the next date's
 * sunrise, each taken from that date's own forecast entry; an endpoint the forecast does not
 * contain stays null. Returns null when today's events are missing outside the polar regions.
 */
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
