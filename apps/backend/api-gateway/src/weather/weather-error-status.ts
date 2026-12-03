import type { WeatherUnavailableReason } from '@weather-news/contracts';

type WeatherErrorCode = WeatherUnavailableReason | 'SERVICE_UNAVAILABLE' | 'SERVICE_TIMEOUT';

export const WEATHER_ERROR_STATUSES: Record<WeatherErrorCode, number> = {
  NO_DATA: 404,
  PROVIDER_UNAVAILABLE: 503,
  PROVIDER_TIMEOUT: 504,
  PROVIDER_INVALID_RESPONSE: 502,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
  SERVICE_TIMEOUT: 504,
};

export function isWeatherErrorCode(code: string): code is WeatherErrorCode {
  return Object.hasOwn(WEATHER_ERROR_STATUSES, code);
}
