import { Inject, Injectable, Optional } from '@nestjs/common';

import { providerJsonRequest, ProviderTransportError } from '@weather-news/backend-common';
import type { UnitSystem } from '@weather-news/contracts';

import { openMeteoConfig, type OpenMeteoClientOptions } from '../../config/weather.config';
import { PRESSURE_HISTORY_HOURS } from './open-meteo.pressure-history';

/** The provider returns the local day before the forecast as its first daily row. */
const PRECEDING_SOLAR_DAYS = 1;
import type { OpenMeteoAirQualityResponse, OpenMeteoForecastResponse } from './open-meteo.types';

export type { OpenMeteoClientOptions } from '../../config/weather.config';

const CURRENT = [
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'weather_code',
  'is_day',
  'pressure_msl',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'cloud_cover',
  'precipitation',
  'uv_index',
];

/**
 * Hourly values cover the pressure history window up to and including the current hour; the daily
 * forecast keeps its own 14-day range.
 */
const HOURLY = ['visibility', 'dew_point_2m', 'pressure_msl'];
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_AIR_QUALITY_RESPONSE_BYTES = 64 * 1024;

const DAILY = [
  'temperature_2m_min',
  'temperature_2m_max',
  'precipitation_sum',
  'precipitation_probability_max',
  'weather_code',
  'sunrise',
  'sunset',
  'uv_index_max',
];

const AIR_QUALITY_CURRENT = ['european_aqi', 'pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone'];

const TRANSPORT_MESSAGES = {
  TIMEOUT: 'Weather provider request timed out',
  NETWORK_ERROR: 'Weather provider request failed',
  HTTP_ERROR: 'Weather provider returned an unsuccessful response',
  INVALID_RESPONSE: 'Weather provider returned invalid JSON',
} as const;

export class OpenMeteoProviderError extends Error {
  constructor(
    readonly code: 'HTTP_ERROR' | 'NETWORK_ERROR' | 'TIMEOUT' | 'INVALID_RESPONSE',
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'OpenMeteoProviderError';
  }
}

function assertCoordinates(latitude: number, longitude: number): void {
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new OpenMeteoProviderError('INVALID_RESPONSE', 'Invalid weather coordinates');
  }
}

function isProviderRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasValidLocation(data: Record<string, unknown>): boolean {
  if (
    'error' in data ||
    typeof data.latitude !== 'number' ||
    !Number.isFinite(data.latitude) ||
    data.latitude < -90 ||
    data.latitude > 90 ||
    typeof data.longitude !== 'number' ||
    !Number.isFinite(data.longitude) ||
    data.longitude < -180 ||
    data.longitude > 180 ||
    typeof data.timezone !== 'string' ||
    data.timezone.length === 0 ||
    /^[+-]/.test(data.timezone)
  ) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en', { timeZone: data.timezone });

    return true;
  } catch {
    return false;
  }
}

function isForecastResponse(value: unknown): value is OpenMeteoForecastResponse {
  return isProviderRecord(value) && hasValidLocation(value);
}

function isAirQualityResponse(value: unknown): value is OpenMeteoAirQualityResponse {
  return isProviderRecord(value) && hasValidLocation(value);
}

@Injectable()
export class OpenMeteoClient {
  private readonly baseUrl: string;
  private readonly airQualityBaseUrl: string;
  private readonly timeoutMs: number | undefined;

  constructor(@Optional() @Inject('OPEN_METEO_OPTIONS') options: OpenMeteoClientOptions = {}) {
    const config = openMeteoConfig(options);
    this.baseUrl = config.baseUrl;
    this.airQualityBaseUrl = config.airQualityBaseUrl;
    this.timeoutMs = config.timeoutMs;
  }

  async fetchForecast(
    latitude: number,
    longitude: number,
    signal?: AbortSignal,
    unitSystem: UnitSystem = 'metric',
  ): Promise<OpenMeteoForecastResponse> {
    assertCoordinates(latitude, longitude);

    const url = new URL(this.baseUrl);
    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: CURRENT.join(','),
      hourly: HOURLY.join(','),
      past_hours: String(PRESSURE_HISTORY_HOURS),
      forecast_hours: '1',
      daily: DAILY.join(','),
      forecast_days: '14',
      // One past day supplies the solar events for the night before the forecast (see the normalizer).
      past_days: String(PRECEDING_SOLAR_DAYS),
      timezone: 'auto',
      temperature_unit: unitSystem === 'metric' ? 'celsius' : 'fahrenheit',
      wind_speed_unit: unitSystem === 'metric' ? 'kmh' : 'mph',
      precipitation_unit: unitSystem === 'metric' ? 'mm' : 'inch',
      timeformat: 'unixtime',
    }).toString();

    const payload = await this.request(url, MAX_RESPONSE_BYTES, signal);

    if (!isForecastResponse(payload)) {
      throw new OpenMeteoProviderError(
        'INVALID_RESPONSE',
        'Weather provider response is incomplete or invalid',
      );
    }

    return payload;
  }

  // Concentrations do not depend on the unit system.
  async fetchAirQuality(
    latitude: number,
    longitude: number,
    signal?: AbortSignal,
  ): Promise<OpenMeteoAirQualityResponse> {
    assertCoordinates(latitude, longitude);

    const url = new URL(this.airQualityBaseUrl);
    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: AIR_QUALITY_CURRENT.join(','),
      timezone: 'auto',
      timeformat: 'unixtime',
    }).toString();

    const payload = await this.request(url, MAX_AIR_QUALITY_RESPONSE_BYTES, signal);

    if (!isAirQualityResponse(payload)) {
      throw new OpenMeteoProviderError(
        'INVALID_RESPONSE',
        'Air quality provider response is incomplete or invalid',
      );
    }

    return payload;
  }

  private async request(url: URL, maxBytes: number, signal?: AbortSignal): Promise<unknown> {
    try {
      return await providerJsonRequest(url, this.timeoutMs ?? (signal ? undefined : 2800), signal, {
        maxBytes,
      });
    } catch (error) {
      if (!(error instanceof ProviderTransportError)) {
        throw error;
      }

      throw new OpenMeteoProviderError(
        error.code,
        TRANSPORT_MESSAGES[error.code],
        error.status,
        error.retryAfterMs,
      );
    }
  }
}
