import type { DailyForecast, PrecedingSolarDay } from '@weather-news/contracts';

import { mapWmoWeatherCode } from './open-meteo.condition';
import {
  InvalidWeatherDataError,
  numberFrom,
  validMeasurement,
  validTimestamp,
} from './open-meteo.values';

function utcInstant(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

export interface DailyDataset {
  readonly forecast: DailyForecast[];
  /** Null only when the provider returned no daily rows at all. */
  readonly precedingDay: PrecedingSolarDay | null;
}

export function normalizeDaily(value: unknown, offset: unknown): DailyDataset {
  if (
    typeof offset !== 'number' ||
    !Number.isInteger(offset) ||
    offset < -43200 ||
    offset > 50400
  ) {
    throw new InvalidWeatherDataError('Invalid daily UTC offset');
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidWeatherDataError('Invalid daily data');
  }

  const data: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  if (!Array.isArray(data.time) || !data.time.every(validTimestamp)) {
    throw new InvalidWeatherDataError('Invalid daily time');
  }

  const times = data.time;
  const dates: string[] = [];

  for (const timestamp of data.time) {
    const shifted = new Date((timestamp + offset) * 1000);
    if (
      !Number.isFinite(shifted.getTime()) ||
      shifted.getUTCHours() !== 0 ||
      shifted.getUTCMinutes() !== 0 ||
      shifted.getUTCSeconds() !== 0
    ) {
      throw new InvalidWeatherDataError('Invalid daily boundary');
    }

    const date = shifted.toISOString().slice(0, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      (dates.length > 0 && date <= dates[dates.length - 1])
    ) {
      throw new InvalidWeatherDataError('Daily dates are not strictly increasing');
    }

    dates.push(date);
  }

  const limits: Record<string, readonly [number, number]> = {
    temperature_2m_min: [-Infinity, Infinity],
    temperature_2m_max: [-Infinity, Infinity],
    precipitation_sum: [0, Infinity],
    precipitation_probability_max: [0, 100],
    weather_code: [0, Infinity],
    uv_index_max: [0, Infinity],
  };

  for (const [field, [min, max]] of Object.entries(limits)) {
    const values = data[field];
    if (values === undefined) {
      continue;
    }

    if (
      !Array.isArray(values) ||
      values.length !== dates.length ||
      !values.every(
        (item) => item === null || validMeasurement(item, min, max, field === 'weather_code'),
      )
    ) {
      throw new InvalidWeatherDataError('Invalid daily measurement');
    }
  }

  for (const field of ['sunrise', 'sunset']) {
    const values = data[field];
    if (values === undefined) {
      continue;
    }

    if (
      !Array.isArray(values) ||
      values.length !== dates.length ||
      !values.every((item) => item === null || validTimestamp(item))
    ) {
      throw new InvalidWeatherDataError('Invalid daily solar time');
    }
  }

  const at = (field: string, index: number): number | null => {
    const values = data[field];

    return Array.isArray(values) ? numberFrom(values[index]) : null;
  };

  const rows = dates.map((date, index) => {
    const sunrise = at('sunrise', index);
    const sunset = at('sunset', index);

    return {
      date,
      aggregationStart: utcInstant(times[index]),
      aggregationEnd: utcInstant(times[index] + 86400),
      minimumTemperature: at('temperature_2m_min', index),
      maximumTemperature: at('temperature_2m_max', index),
      precipitation: at('precipitation_sum', index),
      maximumHourlyPrecipitationProbabilityPercent: at('precipitation_probability_max', index),
      weather: mapWmoWeatherCode(at('weather_code', index), null),
      sunrise: sunrise === null ? null : utcInstant(sunrise),
      sunset: sunset === null ? null : utcInstant(sunset),
      maximumUvIndex: at('uv_index_max', index),
    };
  });

  return splitPrecedingDay(rows);
}

// The request asks for one past day, which the provider places first; it supplies only the solar
// events for the night before the forecast, so it never enters the forecast period.
function splitPrecedingDay(rows: readonly DailyForecast[]): DailyDataset {
  const [preceding, ...forecast] = rows;

  if (preceding === undefined) {
    return { precedingDay: null, forecast: [] };
  }

  const first = forecast[0];
  if (first !== undefined && Date.parse(preceding.date) + 86_400_000 !== Date.parse(first.date)) {
    throw new InvalidWeatherDataError('Preceding daily solar day is not adjacent to the forecast');
  }

  return {
    precedingDay: { date: preceding.date, sunrise: preceding.sunrise, sunset: preceding.sunset },
    forecast,
  };
}
