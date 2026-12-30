import type {
  AirQuality,
  CurrentWeather,
  CurrentWeatherSummary,
  DailyForecast,
  PrecedingSolarDay,
  PressureSample,
  WeatherBatchItem,
  WeatherBatchResponse,
  WeatherCondition,
  WeatherConditionInfo,
  WeatherLocationContext,
  WeatherResponse,
  WeatherSection,
  WeatherUnavailableReason,
  WeatherUnitProfile,
  PrecipitationIntensity,
} from '@weather-news/contracts';

import { WEATHER_BATCH_LIMIT } from '../core/contract-constants';
import {
  array,
  boolean,
  Decoder,
  field,
  instant,
  InvalidResponseError,
  nullable,
  number,
  oneOf,
  record,
  string,
} from '../core/http/decode';
import { freshness } from '../core/http/freshness';

/** The Weather service requests 14 local dates; longer forecasts are rejected. */
export const FORECAST_DAY_LIMIT = 14;
/** Six hours of history and the last full hour. */
const PRESSURE_HISTORY_LIMIT = 7;

const CONDITIONS = [
  'clear',
  'partly-cloudy',
  'overcast',
  'fog',
  'drizzle',
  'freezing-drizzle',
  'rain',
  'freezing-rain',
  'snow',
  'snow-showers',
  'rain-showers',
  'thunderstorm',
  'thunderstorm-hail',
  'unknown',
] as const satisfies readonly WeatherCondition[];

const INTENSITIES = [
  'light',
  'moderate',
  'heavy',
] as const satisfies readonly PrecipitationIntensity[];

const UNAVAILABLE_REASONS = [
  'NO_DATA',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_TIMEOUT',
  'PROVIDER_INVALID_RESPONSE',
  'INTERNAL_ERROR',
] as const satisfies readonly WeatherUnavailableReason[];

const optionalNumber = nullable(number);
const optionalAmount = nullable(amount);
const optionalInstant = nullable(instant);

const METRIC_UNITS: WeatherUnitProfile = {
  temperature: 'celsius',
  windSpeed: 'kilometers-per-hour',
  precipitation: 'millimeters',
  pressure: 'hectopascals',
  visibility: 'kilometers',
  percentage: 'percent',
  windDirection: 'degrees',
  uvIndex: 'uv-index',
  airQualityIndex: 'european-aqi',
  concentration: 'micrograms-per-cubic-meter',
};

function metricUnits(value: unknown, path: string): WeatherUnitProfile {
  const units = record(value, path);

  for (const [name, expected] of Object.entries(METRIC_UNITS)) {
    if (units[name] !== expected) {
      throw new InvalidResponseError(`${path}.${name}`);
    }
  }

  return METRIC_UNITS;
}

function conditionInfo(value: unknown, path: string): WeatherConditionInfo {
  const source = record(value, path);

  return {
    condition: field(source, 'condition', oneOf(CONDITIONS), path),
    intensity: field(source, 'intensity', nullable(oneOf(INTENSITIES)), path),
    isDay: field(source, 'isDay', nullable(boolean), path),
  };
}

function locationContext(value: unknown, path: string): WeatherLocationContext {
  const source = record(value, path);

  return {
    latitude: field(source, 'latitude', number, path),
    longitude: field(source, 'longitude', number, path),
    name: field(source, 'name', string, path),
    country: field(source, 'country', string, path),
    countryCode: field(source, 'countryCode', string, path),
    timezone: field(source, 'timezone', string, path),
  };
}

function currentWeather(value: unknown, path: string): CurrentWeather {
  const source = record(value, path);
  const read = (name: string): number | null => field(source, name, optionalNumber, path);

  return {
    temperature: read('temperature'),
    apparentTemperature: read('apparentTemperature'),
    relativeHumidityPercent: read('relativeHumidityPercent'),
    dewPoint: read('dewPoint'),
    pressure: read('pressure'),
    pressureHistory: field(
      source,
      'pressureHistory',
      array(pressureSample, PRESSURE_HISTORY_LIMIT),
      path,
    ),
    windSpeed: read('windSpeed'),
    windDirectionDegrees: read('windDirectionDegrees'),
    windGust: read('windGust'),
    cloudCoverPercent: read('cloudCoverPercent'),
    precipitation: read('precipitation'),
    precipitationIntervalSeconds: read('precipitationIntervalSeconds'),
    visibility: read('visibility'),
    uvIndex: read('uvIndex'),
    weather: field(source, 'weather', conditionInfo, path),
    observedAt: field(source, 'observedAt', instant, path),
  };
}

function pressureSample(value: unknown, path: string): PressureSample {
  const source = record(value, path);

  return {
    time: field(source, 'time', instant, path),
    pressure: field(source, 'pressure', amount, path),
  };
}

function precedingSolarDay(value: unknown, path: string): PrecedingSolarDay {
  const source = record(value, path);

  return {
    date: field(source, 'date', localDate, path),
    sunrise: field(source, 'sunrise', optionalInstant, path),
    sunset: field(source, 'sunset', optionalInstant, path),
  };
}

function dailyForecast(value: unknown, path: string): DailyForecast {
  const source = record(value, path);
  const read = (name: string): number | null => field(source, name, optionalNumber, path);

  return {
    date: field(source, 'date', localDate, path),
    aggregationStart: field(source, 'aggregationStart', instant, path),
    aggregationEnd: field(source, 'aggregationEnd', instant, path),
    minimumTemperature: read('minimumTemperature'),
    maximumTemperature: read('maximumTemperature'),
    precipitation: read('precipitation'),
    maximumHourlyPrecipitationProbabilityPercent: read(
      'maximumHourlyPrecipitationProbabilityPercent',
    ),
    weather: field(source, 'weather', conditionInfo, path),
    sunrise: field(source, 'sunrise', optionalInstant, path),
    sunset: field(source, 'sunset', optionalInstant, path),
    maximumUvIndex: read('maximumUvIndex'),
  };
}

function airQuality(value: unknown, path: string): AirQuality {
  const source = record(value, path);
  const read = (name: string): number | null => field(source, name, optionalAmount, path);

  return {
    europeanAqi: read('europeanAqi'),
    pm2_5: read('pm2_5'),
    pm10: read('pm10'),
    nitrogenDioxide: read('nitrogenDioxide'),
    ozone: read('ozone'),
    observedAt: field(source, 'observedAt', instant, path),
  };
}

function amount(value: unknown, path: string): number {
  const result = number(value, path);

  if (result < 0) {
    throw new InvalidResponseError(path);
  }

  return result;
}

function localDate(value: unknown, path: string): string {
  const text = string(value, path);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new InvalidResponseError(path);
  }

  return text;
}

function section<T>(decode: Decoder<T>): Decoder<WeatherSection<T>> {
  return (value, path) => {
    const source = record(value, path);

    if (source['status'] === 'available') {
      return {
        status: 'available',
        data: field(source, 'data', decode, path),
        freshness: field(source, 'freshness', freshness, path),
      };
    }

    if (source['status'] === 'unavailable') {
      return {
        status: 'unavailable',
        reason: field(source, 'reason', oneOf(UNAVAILABLE_REASONS), path),
      };
    }

    throw new InvalidResponseError(`${path}.status`);
  };
}

export const decodeWeatherResponse: Decoder<WeatherResponse> = (value, path) => {
  const source = record(value, path);

  return {
    unitSystem: field(source, 'unitSystem', oneOf(['metric'] as const), path),
    units: field(source, 'units', metricUnits, path),
    location: field(source, 'location', locationContext, path),
    current: field(source, 'current', section(currentWeather), path),
    forecast: field(source, 'forecast', section(array(dailyForecast, FORECAST_DAY_LIMIT)), path),
    precedingDay: field(source, 'precedingDay', section(precedingSolarDay), path),
    airQuality: field(source, 'airQuality', section(airQuality), path),
  };
};

export const decodeCurrentWeatherSummary: Decoder<CurrentWeatherSummary> = (value, path) => {
  const source = record(value, path);

  return {
    unitSystem: field(source, 'unitSystem', oneOf(['metric'] as const), path),
    units: field(source, 'units', metricUnits, path),
    location: field(source, 'location', locationContext, path),
    temperature: field(source, 'temperature', optionalNumber, path),
    weather: field(source, 'weather', conditionInfo, path),
    observedAt: field(source, 'observedAt', instant, path),
    freshness: field(source, 'freshness', freshness, path),
  };
};

function batchItem(value: unknown, path: string): WeatherBatchItem {
  const source = record(value, path);

  if (source['status'] === 'available') {
    return { status: 'available', data: field(source, 'data', decodeCurrentWeatherSummary, path) };
  }

  if (source['status'] === 'unavailable') {
    return {
      status: 'unavailable',
      reason: field(source, 'reason', oneOf(UNAVAILABLE_REASONS), path),
    };
  }

  throw new InvalidResponseError(`${path}.status`);
}

export const decodeWeatherBatch: Decoder<WeatherBatchResponse> = (value, path) => {
  const source = record(value, path);

  return { results: field(source, 'results', array(batchItem, WEATHER_BATCH_LIMIT), path) };
};
