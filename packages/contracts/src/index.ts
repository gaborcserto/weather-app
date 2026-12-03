export { serviceNames, pingPatterns } from './common/service.contracts';
export type { ServiceName, PingRequest, PingResponse } from './common/service.contracts';
export type { ApiErrorResponse } from './common/api-error.contracts';
export type { GeographicCoordinates } from './common/geographic.contracts';
export type { DataFreshness } from './common/freshness.contracts';
export type {
  WeatherLocationContext,
  WeatherCondition,
  WeatherConditionInfo,
  CurrentWeather,
  DailyForecast,
  WeatherFreshness,
  WeatherResponse,
  WeatherForecastOnlyResponse,
  WeatherResult,
  CurrentWeatherSummary,
  WeatherLocationRequest,
  WeatherTcpRequest,
  WeatherBatchTcpRequest,
  WeatherBatchItem,
  WeatherBatchResponse,
} from './weather/weather.contracts';
export { weatherPatterns, WEATHER_BATCH_LIMIT } from './weather/weather.patterns';
export type {
  GeocodingLanguage,
  GeocodingLocation,
  GeocodingSearchRequest,
  GeocodingSearchResponse,
} from './geocoding/geocoding.contracts';
export { geocodingPatterns, GEOCODING_RESULT_LIMIT } from './geocoding/geocoding.patterns';
export {
  InvalidGeocodingRequestError,
  validateGeocodingSearch,
} from './geocoding/geocoding.validation';
export type {
  NamedaysRequest,
  NamedaysTcpRequest,
  NamedaysResponse,
} from './calendar/namedays.contracts';
export { calendarPatterns } from './calendar/calendar.patterns';
export {
  InvalidNamedaysRequestError,
  isGregorianLeapYear,
  validateNamedaysRequest,
} from './calendar/namedays.validation';
