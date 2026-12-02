import type {
  CurrentWeather,
  CurrentWeatherSummary,
  DailyForecast,
  WeatherLocationContext,
  WeatherResponse,
} from '@weather-news/contracts';
import { mapWmoWeatherCode } from './weather.condition';
import type { OpenMeteoForecastResponse } from '../integrations/open-meteo/open-meteo.types';

export interface NormalizeWeatherInput {
  provider: OpenMeteoForecastResponse;
  location: Omit<WeatherLocationContext, 'timezone'>;
  retrievedAt: string;
  freshnessMs: number;
}

export function normalizeWeather(input: NormalizeWeatherInput): WeatherResponse {
  const { provider } = input;
  const timezone = validTimezone(provider.timezone);
  const location: WeatherLocationContext = { ...input.location, timezone };
  const currentTime = numberAt(provider.current, 'time');
  const current: CurrentWeather = {
    temperatureC: numberAt(provider.current, 'temperature_2m'),
    apparentTemperatureC: numberAt(provider.current, 'apparent_temperature'),
    relativeHumidityPercent: numberAt(provider.current, 'relative_humidity_2m'),
    dewPointC: hourlyAtCurrent(provider, 'dew_point_2m', currentTime),
    pressureHpa: numberAt(provider.current, 'pressure_msl'),
    windSpeedKmh: numberAt(provider.current, 'wind_speed_10m'),
    windDirectionDegrees: numberAt(provider.current, 'wind_direction_10m'),
    windGustKmh: numberAt(provider.current, 'wind_gusts_10m'),
    cloudCoverPercent: numberAt(provider.current, 'cloud_cover'),
    precipitationMm: numberAt(provider.current, 'precipitation'),
    visibilityMeters: hourlyAtCurrent(provider, 'visibility', currentTime),
    weather: mapWmoWeatherCode(
      numberAt(provider.current, 'weather_code'),
      booleanAt(provider.current, 'is_day'),
    ),
    observedAt: isoInstant(currentTime),
  };
  const daily = normalizeDaily(provider.daily, timezone);
  const retrieved = Date.parse(input.retrievedAt);

  if (!Number.isFinite(retrieved) || !Number.isFinite(input.freshnessMs) || input.freshnessMs < 0) {
    throw new Error('Invalid weather retrieval metadata');
  }

  const retrievedAt = new Date(retrieved).toISOString();
  const freshness = {
    retrievedAt,
    staleAt: new Date(retrieved + input.freshnessMs).toISOString(),
    isStale: false,
  };

  return { location, current, daily, freshness };
}

export function summarizeCurrentWeather(weather: WeatherResponse): CurrentWeatherSummary {
  return {
    location: weather.location,
    temperatureC: weather.current.temperatureC,
    weather: weather.current.weather,
    observedAt: weather.current.observedAt,
    freshness: weather.currentFreshness ?? weather.freshness,
  };
}

function normalizeDaily(
  data: OpenMeteoForecastResponse['daily'],
  timezone: string,
): DailyForecast[] {
  const dates = data.time;
  const length = dates.length;
  const fields = [
    'temperature_2m_min',
    'temperature_2m_max',
    'precipitation_sum',
    'precipitation_probability_max',
    'weather_code',
    'sunrise',
    'sunset',
    'uv_index_max',
  ];

  for (const field of fields) {
    const values = data[field];

    if (values !== undefined && values.length !== length) {
      throw new Error(`Inconsistent daily field: ${field}`);
    }
  }

  return dates.map((timestamp, index) => {
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
      throw new Error('Invalid daily timestamp');
    }

    const date = localDate(timestamp, timezone);
    const sunrise = numberFrom(data.sunrise?.[index]);
    const sunset = numberFrom(data.sunset?.[index]);

    return {
      date,
      minimumTemperatureC: numberFrom(data.temperature_2m_min?.[index]),
      maximumTemperatureC: numberFrom(data.temperature_2m_max?.[index]),
      precipitationMm: numberFrom(data.precipitation_sum?.[index]),
      precipitationProbabilityPercent: numberFrom(data.precipitation_probability_max?.[index]),
      weather: mapWmoWeatherCode(numberFrom(data.weather_code?.[index]), null),
      sunrise: sunrise === null ? null : localDateTime(sunrise, timezone, date),
      sunset: sunset === null ? null : localDateTime(sunset, timezone, date),
      maximumUvIndex: numberFrom(data.uv_index_max?.[index]),
    };
  });
}

function hourlyAtCurrent(
  provider: OpenMeteoForecastResponse,
  field: string,
  current: number | null,
): number | null {
  if (current === null) {
    return null;
  }

  const times = provider.hourly.time;
  const values = provider.hourly[field];

  if (!values || values.length !== times.length) {
    return null;
  }

  const index = times.findIndex(
    (time) => typeof time === 'number' && Math.abs(time - current) < 3600,
  );

  return index < 0 ? null : numberFrom(values[index]);
}

function numberAt(data: Record<string, unknown>, key: string): number | null {
  return numberFrom(data[key]);
}

function numberFrom(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function booleanAt(data: Record<string, unknown>, key: string): boolean | null {
  return data[key] === 1 ? true : data[key] === 0 ? false : null;
}

function isoInstant(seconds: number | null): string {
  if (seconds === null) {
    throw new Error('Missing current observation timestamp');
  }

  const date = new Date(seconds * 1000);

  if (!Number.isFinite(date.getTime())) {
    throw new Error('Invalid current observation timestamp');
  }

  return date.toISOString();
}

function validTimezone(timezone: string): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });

    return timezone;
  } catch {
    throw new Error('Invalid provider timezone');
  }
}

function localDate(seconds: number, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(seconds * 1000));
}

function localDateTime(seconds: number, timezone: string, date: string): string | null {
  const instant = new Date(seconds * 1000);

  if (!Number.isFinite(instant.getTime()) || localDate(seconds, timezone) !== date) {
    return null;
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instant);

  return `${date}T${parts}`;
}
