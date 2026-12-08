import { Inject, Injectable, Optional } from '@nestjs/common';

import { providerJsonRequest, ProviderTransportError } from '@weather-news/backend-common';
import type { UnitSystem } from '@weather-news/contracts';

import { openMeteoConfig, type OpenMeteoClientOptions } from '../../config/weather.config';
import type { OpenMeteoForecastResponse } from './open-meteo.types';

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
];

const HOURLY = ['visibility', 'dew_point_2m'];
const MAX_RESPONSE_BYTES = 1024 * 1024;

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

@Injectable()
export class OpenMeteoClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number | undefined;

  constructor(@Optional() @Inject('OPEN_METEO_OPTIONS') options: OpenMeteoClientOptions = {}) {
    const config = openMeteoConfig(options);
    this.baseUrl = config.baseUrl;
    this.timeoutMs = config.timeoutMs;
  }

  async fetchForecast(
    latitude: number,
    longitude: number,
    signal?: AbortSignal,
    unitSystem: UnitSystem = 'metric',
  ): Promise<OpenMeteoForecastResponse> {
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

    const url = new URL(this.baseUrl);
    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: CURRENT.join(','),
      hourly: HOURLY.join(','),
      daily: DAILY.join(','),
      forecast_days: '14',
      timezone: 'auto',
      temperature_unit: unitSystem === 'metric' ? 'celsius' : 'fahrenheit',
      wind_speed_unit: unitSystem === 'metric' ? 'kmh' : 'mph',
      precipitation_unit: unitSystem === 'metric' ? 'mm' : 'inch',
      timeformat: 'unixtime',
    }).toString();

    let payload: unknown;

    try {
      payload = await providerJsonRequest(
        url,
        this.timeoutMs ?? (signal ? undefined : 2800),
        signal,
        MAX_RESPONSE_BYTES,
      );
    } catch (error) {
      if (!(error instanceof ProviderTransportError)) {
        throw error;
      }

      const messages = {
        TIMEOUT: 'Weather provider request timed out',
        NETWORK_ERROR: 'Weather provider request failed',
        HTTP_ERROR: 'Weather provider returned an unsuccessful response',
        INVALID_RESPONSE: 'Weather provider returned invalid JSON',
      };

      throw new OpenMeteoProviderError(
        error.code,
        messages[error.code],
        error.status,
        error.retryAfterMs,
      );
    }

    if (!isForecastResponse(payload)) {
      throw new OpenMeteoProviderError(
        'INVALID_RESPONSE',
        'Weather provider response is incomplete or invalid',
      );
    }

    return payload;
  }
}

function isForecastResponse(value: unknown): value is OpenMeteoForecastResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const data = value as Record<string, unknown>;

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
