import {
  WEATHER_UNIT_PROFILES,
  type CurrentWeather,
  type DailyForecast,
  type PrecedingSolarDay,
  type WeatherLocationContext,
  type WeatherResponse,
  type WeatherSection,
  type UnitSystem,
} from '@weather-news/contracts';

import { mapWmoWeatherCode } from './open-meteo.condition';
import { normalizeDaily } from './open-meteo.daily';
import { pressureHistory } from './open-meteo.pressure-history';
import type { OpenMeteoForecastResponse } from './open-meteo.types';
import { convertPressure, convertVisibility } from './open-meteo.units';
import {
  InvalidWeatherDataError,
  numberFrom,
  validMeasurement,
  validTimestamp,
} from './open-meteo.values';

export { InvalidWeatherDataError, validTimestamp } from './open-meteo.values';

export interface NormalizeWeatherInput {
  provider: OpenMeteoForecastResponse;
  location: Omit<WeatherLocationContext, 'timezone'>;
  retrievedAt: string;
  freshnessMs: number;
  unitSystem?: UnitSystem;
}

export type ForecastWeather = Omit<WeatherResponse, 'airQuality'>;

function currentUnits(system: UnitSystem): Record<string, string> {
  const temperature = system === 'metric' ? '°C' : '°F';
  const wind = system === 'metric' ? 'km/h' : 'mp/h';

  return {
    temperature_2m: temperature,
    apparent_temperature: temperature,
    relative_humidity_2m: '%',
    pressure_msl: 'hPa',
    wind_speed_10m: wind,
    wind_gusts_10m: wind,
    wind_direction_10m: '°',
    cloud_cover: '%',
    precipitation: system === 'metric' ? 'mm' : 'inch',
    weather_code: 'wmo code',
    is_day: '',
    uv_index: '',
  };
}

function dailyUnits(system: UnitSystem): Record<string, string> {
  const temperature = system === 'metric' ? '°C' : '°F';

  return {
    temperature_2m_min: temperature,
    temperature_2m_max: temperature,
    precipitation_sum: system === 'metric' ? 'mm' : 'inch',
    precipitation_probability_max: '%',
    weather_code: 'wmo code',
    uv_index_max: '',
  };
}

function validateUnits(units: unknown, data: unknown, expected: Record<string, string>): void {
  if (!units || typeof units !== 'object' || Array.isArray(units)) {
    throw new InvalidWeatherDataError('Invalid unit metadata');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new InvalidWeatherDataError('Invalid measurements');
  }

  const fields: Record<string, unknown> = Object.fromEntries(Object.entries(data));
  const actual: Record<string, unknown> = Object.fromEntries(Object.entries(units));

  for (const [field, unit] of Object.entries(expected)) {
    if (fields[field] !== undefined && actual[field] !== unit) {
      throw new InvalidWeatherDataError('Incompatible measurement unit');
    }
  }
}

export function normalizeWeather(input: NormalizeWeatherInput): ForecastWeather {
  const { provider } = input;
  const unitSystem = input.unitSystem ?? 'metric';
  const timezone = validTimezone(provider.timezone);
  const { latitude, longitude, name, country, countryCode } = input.location;

  const location: WeatherLocationContext = {
    latitude,
    longitude,
    name,
    country,
    countryCode,
    timezone,
  };

  let current: WeatherSection<CurrentWeather>;

  try {
    validateUnits(provider.current_units, provider.current, currentUnits(unitSystem));
    validateUnits(provider.hourly_units, provider.hourly, {
      visibility: unitSystem === 'metric' ? 'm' : 'ft',
      dew_point_2m: unitSystem === 'metric' ? '°C' : '°F',
      pressure_msl: 'hPa',
    });
    const currentData = validateCurrent(provider.current, provider.hourly);
    const currentTime = numberAt(currentData, 'time');
    const precipitation = numberAt(currentData, 'precipitation');
    const precipitationIntervalSeconds = precipitationInterval(currentData, provider.current_units);

    const currentWeather: CurrentWeather = {
      temperature: numberAt(currentData, 'temperature_2m'),
      apparentTemperature: numberAt(currentData, 'apparent_temperature'),
      relativeHumidityPercent: numberAt(currentData, 'relative_humidity_2m'),
      dewPoint: hourlyAtCurrent(provider.hourly, 'dew_point_2m', currentTime),
      pressure: convertPressure(numberAt(currentData, 'pressure_msl'), unitSystem),
      pressureHistory:
        currentTime === null ? [] : pressureHistory(provider.hourly, currentTime, unitSystem),
      windSpeed: numberAt(currentData, 'wind_speed_10m'),
      windDirectionDegrees: numberAt(currentData, 'wind_direction_10m'),
      windGust: numberAt(currentData, 'wind_gusts_10m'),
      cloudCoverPercent: numberAt(currentData, 'cloud_cover'),
      precipitation,
      precipitationIntervalSeconds,
      visibility: convertVisibility(
        hourlyAtCurrent(provider.hourly, 'visibility', currentTime),
        unitSystem,
      ),
      uvIndex: numberAt(currentData, 'uv_index'),
      weather: mapWmoWeatherCode(
        numberAt(currentData, 'weather_code'),
        booleanAt(currentData, 'is_day'),
      ),
      observedAt: isoInstant(currentTime),
    };

    current = { status: 'available', data: currentWeather, freshness: createFreshness(input) };
  } catch (error) {
    if (!(error instanceof InvalidWeatherDataError)) {
      throw error;
    }

    current = { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' };
  }

  let forecast: WeatherSection<DailyForecast[]>;
  let precedingDay: WeatherSection<PrecedingSolarDay>;

  try {
    validateUnits(provider.daily_units, provider.daily, dailyUnits(unitSystem));
    const daily = normalizeDaily(provider.daily, provider.utc_offset_seconds);
    forecast = { status: 'available', data: daily.forecast, freshness: createFreshness(input) };
    precedingDay =
      daily.precedingDay === null
        ? { status: 'unavailable', reason: 'NO_DATA' }
        : {
            status: 'available',
            data: daily.precedingDay,
            freshness: createFreshness(input),
          };
  } catch (error) {
    if (!(error instanceof InvalidWeatherDataError)) {
      throw error;
    }

    forecast = { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' };
    precedingDay = { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' };
  }

  return {
    unitSystem,
    units: WEATHER_UNIT_PROFILES[unitSystem],
    location,
    current,
    forecast,
    precedingDay,
  };
}

function precipitationInterval(current: Record<string, unknown>, units: unknown): number | null {
  if (current.precipitation === null || current.precipitation === undefined) {
    return null;
  }

  const interval = current.interval;
  if (!Number.isSafeInteger(interval) || typeof interval !== 'number' || interval <= 0) {
    throw new InvalidWeatherDataError('Invalid precipitation interval');
  }

  if (
    !units ||
    typeof units !== 'object' ||
    !('interval' in units) ||
    units.interval !== 'seconds'
  ) {
    throw new InvalidWeatherDataError('Invalid precipitation interval unit');
  }

  return interval;
}

export function createFreshness(input: Pick<NormalizeWeatherInput, 'retrievedAt' | 'freshnessMs'>) {
  const retrieved = Date.parse(input.retrievedAt);
  if (!Number.isFinite(retrieved) || !Number.isFinite(input.freshnessMs) || input.freshnessMs < 0) {
    throw new Error('Invalid weather retrieval metadata');
  }

  return {
    retrievedAt: new Date(retrieved).toISOString(),
    staleAt: new Date(retrieved + input.freshnessMs).toISOString(),
    isStale: false,
  };
}

function validateCurrent(value: unknown, hourly: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidWeatherDataError('Invalid current weather');
  }

  const current: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  if (!validTimestamp(current.time)) {
    throw new InvalidWeatherDataError('Invalid current time');
  }

  const limits: Record<string, readonly [number, number]> = {
    temperature_2m: [-Infinity, Infinity],
    apparent_temperature: [-Infinity, Infinity],
    relative_humidity_2m: [0, 100],
    pressure_msl: [0, Infinity],
    wind_speed_10m: [0, Infinity],
    wind_direction_10m: [0, 360],
    wind_gusts_10m: [0, Infinity],
    cloud_cover: [0, 100],
    precipitation: [0, Infinity],
    weather_code: [0, Infinity],
    is_day: [0, 1],
    uv_index: [0, Infinity],
  };

  for (const [field, [min, max]] of Object.entries(limits)) {
    const item = current[field];
    if (item === undefined || item === null) {
      continue;
    }

    if (!validMeasurement(item, min, max, field === 'weather_code' || field === 'is_day')) {
      throw new InvalidWeatherDataError('Invalid current measurement');
    }
  }

  if (!hourly || typeof hourly !== 'object' || Array.isArray(hourly)) {
    throw new InvalidWeatherDataError('Invalid hourly data');
  }

  const hourlyData: Record<string, unknown> = Object.fromEntries(Object.entries(hourly));
  if (!Array.isArray(hourlyData.time) || !hourlyData.time.every(validTimestamp)) {
    throw new InvalidWeatherDataError('Invalid hourly time');
  }

  for (const field of ['visibility', 'dew_point_2m', 'pressure_msl']) {
    const values = hourlyData[field];
    if (values === undefined) {
      continue;
    }

    if (
      !Array.isArray(values) ||
      values.length !== hourlyData.time.length ||
      !values.every(
        (item) =>
          item === null ||
          validMeasurement(item, field === 'dew_point_2m' ? -Infinity : 0, Infinity),
      )
    ) {
      throw new InvalidWeatherDataError('Invalid hourly measurement');
    }
  }

  return current;
}

const HOUR_SECONDS = 3600;

// Current conditions use a 15-minute grid while hourly values are instantaneous, so an observation
// takes the latest hourly value at or before it within the same hour. Nothing is interpolated.
function hourlyAtCurrent(hourly: unknown, field: string, current: number | null): number | null {
  if (current === null) {
    return null;
  }

  if (!hourly || typeof hourly !== 'object' || Array.isArray(hourly)) {
    return null;
  }

  const data: Record<string, unknown> = Object.fromEntries(Object.entries(hourly));
  const times = data.time;
  const values = data[field];
  if (!Array.isArray(times) || !Array.isArray(values)) {
    return null;
  }

  if (values.length !== times.length) {
    return null;
  }

  let index = -1;

  times.forEach((time: unknown, candidate) => {
    const latest = times[index];

    if (
      typeof time === 'number' &&
      time <= current &&
      current - time < HOUR_SECONDS &&
      (typeof latest !== 'number' || time > latest)
    ) {
      index = candidate;
    }
  });

  return index < 0 ? null : numberFrom(values[index]);
}

function numberAt(data: Record<string, unknown>, key: string): number | null {
  return numberFrom(data[key]);
}

function booleanAt(data: Record<string, unknown>, key: string): boolean | null {
  return data[key] === 1 ? true : data[key] === 0 ? false : null;
}

function isoInstant(seconds: number | null): string {
  if (seconds === null) {
    throw new InvalidWeatherDataError('Missing current observation timestamp');
  }

  const date = new Date(seconds * 1000);

  if (!Number.isFinite(date.getTime())) {
    throw new InvalidWeatherDataError('Invalid current observation timestamp');
  }

  return date.toISOString();
}

function validTimezone(timezone: string): string {
  if (typeof timezone !== 'string' || timezone.length === 0 || /^[+-]/.test(timezone)) {
    throw new InvalidWeatherDataError('Invalid provider timezone');
  }

  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });

    return timezone;
  } catch {
    throw new InvalidWeatherDataError('Invalid provider timezone');
  }
}
