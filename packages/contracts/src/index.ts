export const serviceNames = ['weather', 'geocoding', 'calendar', 'news'] as const;
export type ServiceName = (typeof serviceNames)[number];
export const pingPatterns: Record<ServiceName, string> = {
  weather: 'weather.ping',
  geocoding: 'geocoding.ping',
  calendar: 'calendar.ping',
  news: 'news.ping',
};
export interface PingRequest {
  requestId: string;
}
export interface PingResponse {
  service: ServiceName;
}
export interface ApiErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  requestId: string;
  retryable: boolean;
}

export interface GeographicCoordinates {
  latitude: number;
  longitude: number;
}

export interface WeatherLocationContext extends GeographicCoordinates {
  name: string;
  country: string;
  countryCode: string;
  timezone: string;
}

export type WeatherCondition =
  | 'clear'
  | 'partly-cloudy'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'freezing-drizzle'
  | 'rain'
  | 'freezing-rain'
  | 'snow'
  | 'snow-showers'
  | 'rain-showers'
  | 'thunderstorm'
  | 'thunderstorm-hail'
  | 'unknown';

export interface WeatherConditionInfo {
  condition: WeatherCondition;
  isDay: boolean | null;
  providerCode: number | null;
}

export interface CurrentWeather {
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  relativeHumidityPercent: number | null;
  dewPointC: number | null;
  pressureHpa: number | null;
  windSpeedKmh: number | null;
  windDirectionDegrees: number | null;
  windGustKmh: number | null;
  cloudCoverPercent: number | null;
  precipitationMm: number | null;
  visibilityMeters: number | null;
  weather: WeatherConditionInfo;
  observedAt: string;
}

export interface DailyForecast {
  date: string;
  minimumTemperatureC: number | null;
  maximumTemperatureC: number | null;
  precipitationMm: number | null;
  precipitationProbabilityPercent: number | null;
  weather: WeatherConditionInfo;
  sunrise: string | null;
  sunset: string | null;
  maximumUvIndex: number | null;
}

export interface WeatherFreshness {
  retrievedAt: string;
  staleAt: string;
  isStale: boolean;
}

export interface WeatherResponse {
  location: WeatherLocationContext;
  current: CurrentWeather;
  daily: DailyForecast[];
  freshness: WeatherFreshness;
  currentFreshness?: WeatherFreshness;
  forecastFreshness?: WeatherFreshness;
  forecastStatus?: 'unavailable';
}

export interface WeatherForecastOnlyResponse {
  location: WeatherLocationContext;
  current: null;
  daily: DailyForecast[];
  freshness: WeatherFreshness;
  forecastFreshness: WeatherFreshness;
  currentStatus: 'unavailable';
}

export type WeatherResult = WeatherResponse | WeatherForecastOnlyResponse;

export interface CurrentWeatherSummary {
  location: WeatherLocationContext;
  temperatureC: number | null;
  weather: WeatherConditionInfo;
  observedAt: string;
  freshness: WeatherFreshness;
}

export const weatherPatterns = {
  forecast: 'weather.forecast',
  current: 'weather.current',
  batch: 'weather.current.batch',
} as const;
export const WEATHER_BATCH_LIMIT = 10;
export interface WeatherLocationRequest extends GeographicCoordinates {
  name: string;
  country: string;
  countryCode: string;
}
export interface WeatherTcpRequest {
  requestId: string;
  location: WeatherLocationRequest;
}
export interface WeatherBatchTcpRequest {
  requestId: string;
  locations: WeatherLocationRequest[];
}
export type WeatherBatchItem =
  { status: 'available'; data: CurrentWeatherSummary } | { status: 'unavailable' };
export interface WeatherBatchResponse {
  results: WeatherBatchItem[];
}
