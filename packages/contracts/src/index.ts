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

export const geocodingPatterns = { search: 'geocoding.search' } as const;
export const GEOCODING_RESULT_LIMIT = 10;
export type GeocodingLanguage = 'hu' | 'en';
export interface GeocodingLocation extends GeographicCoordinates {
  id: string;
  name: string;
  country: string | null;
  countryCode: string | null;
  admin1: string | null;
  admin2: string | null;
  admin3: string | null;
  admin4: string | null;
  timezone: string | null;
}
export interface GeocodingSearchRequest {
  requestId: string;
  query: string;
  language: GeocodingLanguage;
  limit: number;
}
export interface GeocodingSearchResponse {
  locations: GeocodingLocation[];
  freshness: WeatherFreshness;
}

export class InvalidGeocodingRequestError extends Error {
  constructor() {
    super('Invalid geocoding request');
    this.name = 'InvalidGeocodingRequestError';
  }
}

export function validateGeocodingSearch(value: unknown): Omit<GeocodingSearchRequest, 'requestId'> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidGeocodingRequestError();
  }

  if (
    !('query' in value) ||
    typeof value.query !== 'string' ||
    !('language' in value) ||
    (value.language !== 'hu' && value.language !== 'en') ||
    !('limit' in value) ||
    typeof value.limit !== 'number' ||
    !Number.isInteger(value.limit) ||
    value.limit < 1 ||
    value.limit > GEOCODING_RESULT_LIMIT
  ) {
    throw new InvalidGeocodingRequestError();
  }

  const query = value.query.normalize('NFC');
  const characters = Array.from(query);
  const length = characters.length;

  if (
    query.trim() !== query ||
    length < 3 ||
    length > 100 ||
    characters.some((character) => {
      const code = character.codePointAt(0);

      return code !== undefined && (code < 32 || (code >= 127 && code <= 159));
    }) ||
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(query)
  ) {
    throw new InvalidGeocodingRequestError();
  }

  return { query, language: value.language, limit: value.limit };
}
