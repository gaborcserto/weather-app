import { Inject, Injectable, Optional } from '@nestjs/common';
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
  private readonly timeoutMs: number;

  constructor(@Optional() @Inject('OPEN_METEO_OPTIONS') options: OpenMeteoClientOptions = {}) {
    const config = openMeteoConfig(options);
    this.baseUrl = config.baseUrl;
    this.timeoutMs = config.timeoutMs;
  }

  async fetchForecast(
    latitude: number,
    longitude: number,
    signal?: AbortSignal,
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
      temperature_unit: 'celsius',
      wind_speed_unit: 'kmh',
      precipitation_unit: 'mm',
      timeformat: 'unixtime',
    }).toString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
    }

    try {
      let response: Response;

      try {
        response = await fetch(url, { signal: controller.signal, redirect: 'manual' });
      } catch (_error) {
        if (controller.signal.aborted) {
          throw new OpenMeteoProviderError('TIMEOUT', 'Weather provider request timed out');
        }

        throw new OpenMeteoProviderError('NETWORK_ERROR', 'Weather provider request failed');
      }

      if (!response.ok) {
        throw new OpenMeteoProviderError(
          'HTTP_ERROR',
          'Weather provider returned an unsuccessful response',
          response.status,
          parseRetryAfter(response.headers.get('retry-after')),
        );
      }

      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        throw new OpenMeteoProviderError(
          'INVALID_RESPONSE',
          'Weather provider returned invalid JSON',
        );
      }

      if (!isForecastResponse(payload)) {
        throw new OpenMeteoProviderError(
          'INVALID_RESPONSE',
          'Weather provider response is incomplete or invalid',
        );
      }

      return payload;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
}

function isForecastResponse(value: unknown): value is OpenMeteoForecastResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const data = value as Record<string, unknown>;
  const current = data.current;
  const hourly = data.hourly;
  const daily = data.daily;

  if (
    typeof data.timezone !== 'string' ||
    !isRecord(current) ||
    !isRecord(hourly) ||
    !isRecord(daily)
  ) {
    return false;
  }

  return (
    typeof current.time === 'number' &&
    Array.isArray(hourly.time) &&
    Array.isArray(daily.time) &&
    daily.time.length > 0
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  const seconds = /^\d+$/.test(value) ? Number(value) : NaN;
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}
