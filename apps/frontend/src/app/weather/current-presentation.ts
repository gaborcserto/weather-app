import type {
  DailyCalendarResponse,
  DailyForecast,
  WeatherCondition,
  WeatherConditionInfo,
  WeatherResponse,
} from '@weather-news/contracts';

import { localDate, localTimeReading } from '../core/clock';
import type { TimeReading } from '../core/machine-readable';
import { CurrentWeather } from '../dashboard.types';
import { MessageKey, Messages } from '../i18n/messages.en';
import { Language } from '../language.service';
import { LocalizedLocationDetails, locationLabel } from '../location/location';
import { measurements } from './details/measurements';
import { windDrift } from './scene/weather-particles';
import { particleStyle, weatherScene } from './scene/weather-scene';
import { TemperatureUnit, temperatureReading } from './temperature';
import { weatherIcon } from './weather-icon';

export const CONDITION_LABELS: Readonly<Record<WeatherCondition, MessageKey>> = {
  clear: 'conditionClear',
  'partly-cloudy': 'conditionPartlyCloudy',
  overcast: 'conditionOvercast',
  fog: 'conditionFog',
  drizzle: 'conditionDrizzle',
  'freezing-drizzle': 'conditionFreezingDrizzle',
  rain: 'conditionRain',
  'freezing-rain': 'conditionFreezingRain',
  snow: 'conditionSnow',
  'snow-showers': 'conditionSnowShowers',
  'rain-showers': 'conditionRainShowers',
  thunderstorm: 'conditionThunderstorm',
  'thunderstorm-hail': 'conditionThunderstormHail',
  unknown: 'conditionUnknown',
};

export interface PresentationContext {
  readonly now: number;
  readonly unit: TemperatureUnit;
  readonly language: Language;
  readonly text: Messages;
}

/** The local date in words, machine-readable as the zone's calendar date; null for a bad zone. */
function dateReading(instant: number, timeZone: string, language: Language): TimeReading | null {
  const datetime = localDate(instant, timeZone);

  if (datetime === null) {
    return null;
  }

  try {
    const text = new Intl.DateTimeFormat(language, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone,
    }).format(instant);

    return { text, datetime };
  } catch {
    return null;
  }
}

/** The forecast day matching the location's local date, which carries today's extremes and sun times. */
function today(weather: WeatherResponse, date: string | null): DailyForecast | null {
  const forecast = weather.forecast;

  if (forecast.status !== 'available' || date === null) {
    return null;
  }

  return forecast.data.find((day) => day.date === date) ?? null;
}

/** Holiday names are never translated: the provider's English name is preferred only in English. */
function holidayNames(calendar: DailyCalendarResponse | null, language: Language): string[] {
  if (calendar?.holidays.status !== 'available') {
    return [];
  }

  return calendar.holidays.holidays.flatMap((holiday) => {
    const name =
      language === 'en'
        ? (holiday.englishName ?? holiday.localName)
        : (holiday.localName ?? holiday.englishName);

    return name ? [name] : [];
  });
}

/** Primary name-day names for the calendar's date; undefined when unavailable or empty. */
function nameDays(calendar: DailyCalendarResponse | null): string | undefined {
  if (!calendar?.date || calendar.namedays.status !== 'available') {
    return undefined;
  }

  return calendar.namedays.primary.join(', ') || undefined;
}

type ConditionView = Pick<
  CurrentWeather,
  'condition' | 'icon' | 'scene' | 'particles' | 'intensity' | 'night'
>;

/** Dawn and dusk extend this far either side of sunrise and sunset. */
const TWILIGHT_WINDOW_MS = 45 * 60_000;

/** The observed condition's label, icon and scene; neutral values when it is unknown. */
function conditionView(info: WeatherConditionInfo | null, text: Messages): ConditionView {
  if (!info) {
    return {
      condition: null,
      icon: null,
      scene: null,
      particles: null,
      intensity: null,
      night: false,
    };
  }

  return {
    condition: { text: text[CONDITION_LABELS[info.condition]], value: info.condition },
    icon: weatherIcon(info.condition, info.isDay),
    scene: weatherScene(info.condition),
    particles: particleStyle(info.condition),
    intensity: info.intensity,
    night: info.isDay === false,
  };
}

/** Whether now lies within the dawn or dusk window of today's reported sun times. */
function isTwilight(day: DailyForecast | null, now: number): boolean {
  return [day?.sunrise, day?.sunset].some(
    (instant) => instant != null && Math.abs(now - Date.parse(instant)) <= TWILIGHT_WINDOW_MS,
  );
}

/**
 * Builds the hero and measurement presentation. Missing measurements are null or unavailable
 * rather than estimated, and the location's own time zone drives every date and time.
 */
export function currentWeatherView(
  location: LocalizedLocationDetails,
  weather: WeatherResponse,
  calendar: DailyCalendarResponse | null,
  context: PresentationContext,
): CurrentWeather {
  const { now, unit, language } = context;
  const zone = weather.location.timezone;
  const day = today(weather, calendar?.date ?? localDate(now, zone));
  const current = weather.current.status === 'available' ? weather.current.data : null;
  const temperature = (value: number | null | undefined) =>
    temperatureReading(value ?? null, unit, language);
  const high = temperature(day?.maximumTemperature);
  const low = temperature(day?.minimumTemperature);

  return {
    location: locationLabel(location),
    date: dateReading(now, zone, language),
    time: localTimeReading(now, zone, language),
    temperature: temperature(current?.temperature),
    apparentTemperature: temperature(current?.apparentTemperature),
    ...conditionView(current?.weather ?? null, context.text),
    twilight: isTwilight(day, now),
    windDrift: windDrift(current?.windSpeed ?? null, current?.windDirectionDegrees ?? null),
    measurements: measurements(weather, day, context),
    extremes: high && low ? { high, low } : undefined,
    nameDays: nameDays(calendar),
    holidays: holidayNames(calendar, language),
  };
}
