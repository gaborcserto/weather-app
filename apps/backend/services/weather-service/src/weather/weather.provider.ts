import type {
  WeatherLocationRequest,
  WeatherResponse,
  WeatherUnavailableReason,
  UnitSystem,
} from '@weather-news/contracts';

export const WEATHER_PROVIDER = Symbol('WEATHER_PROVIDER');

export type WeatherProviderRequest = WeatherLocationRequest & { unitSystem: UnitSystem };

export interface WeatherProvider {
  getWeather(request: WeatherProviderRequest): Promise<WeatherResponse>;
}

export class WeatherProviderFailure extends Error {
  constructor(readonly reason: WeatherUnavailableReason) {
    super('Weather provider failed');
  }
}
