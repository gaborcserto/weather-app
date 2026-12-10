import type { WeatherResponse } from '@weather-news/contracts';

import { Messages } from '../../i18n/messages.en';
import { Language } from '../../language.service';
import { CONDITION_LABELS } from '../current-presentation';
import { celsiusTo, TemperatureUnit } from '../temperature';
import { weatherIcon } from '../weather-icon';
import { ForecastDay } from './forecast.types';

/** Forecast dates are already local calendar dates, so they are formatted as UTC noon. */
function formatDate(date: string, language: Language, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' }).format(
    Date.parse(`${date}T12:00:00Z`),
  );
}

function temperature(celsius: number | null, unit: TemperatureUnit): number | null {
  if (celsius === null) {
    return null;
  }

  const value = Math.round(celsiusTo(unit, celsius));

  return value === 0 ? 0 : value;
}

/** Every forecast day in order; missing values stay null so the chart shows gaps, not guesses. */
export function forecastDays(
  weather: WeatherResponse,
  unit: TemperatureUnit,
  language: Language,
  text: Messages,
): ForecastDay[] {
  if (weather.forecast.status !== 'available') {
    return [];
  }

  return weather.forecast.data.map((day) => ({
    date: day.date,
    label: formatDate(day.date, language, { weekday: 'short' }),
    dateLabel: formatDate(day.date, language, { month: 'short', day: 'numeric' }),
    icon: weatherIcon(day.weather.condition, true),
    condition: text[CONDITION_LABELS[day.weather.condition]],
    maximum: temperature(day.maximumTemperature, unit),
    minimum: temperature(day.minimumTemperature, unit),
    precipitation: day.precipitation,
    probability: day.maximumHourlyPrecipitationProbabilityPercent,
  }));
}
