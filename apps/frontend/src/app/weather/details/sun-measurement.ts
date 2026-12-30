import type { DailyForecast, WeatherResponse } from '@weather-news/contracts';

import { localDate, localTimeReading } from '../../core/clock';
import type { TimeReading } from '../../core/machine-readable';
import type { Messages } from '../../i18n/messages.en';
import { formatMessage, type Language } from '../../language.service';
import { formatDuration, formatPercent } from './measurement-format';
import { type SolarEventDay, type SolarPeriod, solarPeriod } from './solar-period';

export interface SolarEndpoint {
  readonly name: string;
  readonly time: TimeReading | null;
}

// The arc position is the elapsed share of the period, not the sun's or moon's altitude.
export interface SolarView {
  readonly phase: 'day' | 'night';
  readonly polar: boolean;
  readonly progress: number | null;
  readonly endpoints: readonly [start: SolarEndpoint, end: SolarEndpoint] | null;
  readonly duration: SolarDuration | null;
  readonly countdown: string | null;
  readonly description: string | null;
}

export interface SolarDuration {
  readonly label: string;
  readonly value: string;
}

export interface SolarContext {
  readonly now: number;
  readonly language: Language;
  readonly text: Messages;
}

type SolarDayPeriod = Extract<SolarPeriod, { polar: false }>;

// The preceding day supplies only the night before the forecast; the forecast period itself is
// passed unchanged, so it never gains a day.
function solarDays(
  weather: WeatherResponse,
  forecast: readonly DailyForecast[],
): readonly SolarEventDay[] {
  return weather.precedingDay.status === 'available'
    ? [weather.precedingDay.data, ...forecast]
    : forecast;
}

function solarEndpoints(
  period: SolarDayPeriod,
  timeZone: string,
  context: SolarContext,
): readonly [SolarEndpoint, SolarEndpoint] {
  const { language, text } = context;
  const time = (instant: number | null) =>
    instant === null ? null : localTimeReading(instant, timeZone, language);
  const [startName, endName] =
    period.phase === 'day' ? [text.sunrise, text.sunset] : [text.sunset, text.sunrise];

  return [
    { name: startName, time: time(period.start) },
    { name: endName, time: time(period.end) },
  ];
}

// The period length is a measurement: its label (daylight or nighttime) and its value.
function solarDuration(period: SolarDayPeriod, context: SolarContext): SolarDuration | null {
  const { text } = context;
  const { start, end, phase } = period;

  if (start === null || end === null) {
    return null;
  }

  return {
    label: phase === 'day' ? text.daylightLabel : text.nighttimeLabel,
    value: formatDuration(end - start, text),
  };
}

// Before a known period, the card counts down to the next sunrise instead of stating a length.
function solarCountdown(period: SolarDayPeriod, context: SolarContext): string | null {
  const { text, now } = context;
  const { start, end } = period;

  if (start !== null && end !== null) {
    return null;
  }

  return end === null
    ? null
    : formatMessage(text.sunriseIn, { duration: formatDuration(end - now, text) });
}

function periodView(period: SolarPeriod, timeZone: string, context: SolarContext): SolarView {
  const { language, text } = context;

  if (period.polar) {
    return {
      phase: period.phase,
      polar: true,
      progress: null,
      endpoints: null,
      duration: null,
      countdown: null,
      description: period.phase === 'day' ? text.polarDay : text.polarNight,
    };
  }

  const elapsed = period.progress === null ? null : formatPercent(period.progress * 100, language);
  const passed = period.phase === 'day' ? text.daylightPassed : text.nightPassed;

  return {
    phase: period.phase,
    polar: false,
    progress: period.progress,
    endpoints: solarEndpoints(period, timeZone, context),
    duration: solarDuration(period, context),
    countdown: solarCountdown(period, context),
    description: elapsed === null ? null : formatMessage(passed, { value: elapsed }),
  };
}

// Null when the forecast or the local date is unavailable. Outside the polar regions a date without
// valid events makes the card unavailable rather than estimated.
export function sunView(weather: WeatherResponse, context: SolarContext): SolarView | null {
  const timeZone = weather.location.timezone;
  const date = localDate(context.now, timeZone);

  if (weather.forecast.status !== 'available' || date === null) {
    return null;
  }

  const period = solarPeriod({
    now: context.now,
    date,
    days: solarDays(weather, weather.forecast.data),
    isDay: weather.current.status === 'available' ? weather.current.data.weather.isDay : null,
    latitude: weather.location.latitude,
  });

  return period ? periodView(period, timeZone, context) : null;
}
