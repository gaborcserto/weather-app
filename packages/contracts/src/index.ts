export { serviceNames, pingPatterns } from './common/service.contracts';
export type { ServiceName, PingRequest, PingResponse } from './common/service.contracts';
export type { ApiErrorResponse } from './common/api-error.contracts';
export type { GeographicCoordinates, GeographicExtent } from './common/geographic.contracts';
export type { DataFreshness } from './common/freshness.contracts';
export type {
  WeatherLocationContext,
  WeatherCondition,
  WeatherConditionInfo,
  PrecipitationIntensity,
  CurrentWeather,
  PressureSample,
  AirQuality,
  DailyForecast,
  PrecedingSolarDay,
  WeatherSection,
  WeatherUnavailableReason,
  WeatherResponse,
  CurrentWeatherSummary,
  WeatherLocationRequest,
  WeatherTcpRequest,
  WeatherBatchTcpRequest,
  WeatherBatchItem,
  WeatherBatchResponse,
} from './weather/weather.contracts';
export { weatherPatterns, WEATHER_BATCH_LIMIT } from './weather/weather.patterns';
export {
  DEFAULT_UNIT_SYSTEM,
  UNIT_SYSTEMS,
  WEATHER_UNIT_PROFILES,
  normalizeUnitSystem,
} from './weather/weather.units';
export type { UnitSystem, WeatherUnitProfile } from './weather/weather.units';
export type {
  GeocodingUnavailableReason,
  GeocodingLanguage,
  GeocodingLocation,
  GeocodingLookupRequest,
  GeocodingLookupResponse,
  GeocodingReverseRequest,
  GeocodingReverseResponse,
  GeocodingSearchRequest,
  GeocodingSearchResponse,
} from './geocoding/geocoding.contracts';
export { geocodingPatterns, GEOCODING_RESULT_LIMIT } from './geocoding/geocoding.patterns';
export {
  InvalidGeocodingRequestError,
  isLocationId,
  validateGeocodingLookup,
  validateGeocodingReverse,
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

export type {
  PublicHolidaysRequest,
  PublicHolidaysTcpRequest,
  NationalPublicHoliday,
  PublicHolidaysUnavailableReason,
  PublicHolidaysResponse,
} from './calendar/public-holidays.contracts';
export {
  InvalidPublicHolidaysRequestError,
  validatePublicHolidaysRequest,
} from './calendar/public-holidays.validation';
export type {
  DailyCalendarRequest,
  DailyCalendarTcpRequest,
  DailyNamedaysSection,
  DailyHolidaysSection,
  DailyCalendarResponse,
} from './calendar/daily-calendar.contracts';
export {
  InvalidDailyCalendarRequestError,
  validateDailyCalendarRequest,
} from './calendar/daily-calendar.validation';
export type {
  NewsSource,
  NewsSourceRegion,
  NewsSourceCatalog,
  NewsArticle,
  NewsArticleImage,
  NewsRequest,
  NewsTcpRequest,
  NewsCatalogTcpRequest,
  NewsUnavailableReason,
  NewsSourceOutcome,
  NewsResponse,
} from './news/news.contracts';
export { NEWS_SOURCE_REGIONS, NEWS_UNAVAILABLE_REASONS } from './news/news.contracts';
export {
  newsPatterns,
  NEWS_SOURCE_SELECTION_LIMIT,
  NEWS_ARTICLES_PER_SOURCE_LIMIT,
  NEWS_ARTICLES_LIMIT,
  NEWS_SOURCE_ID_MAX_LENGTH,
  NEWS_ARTICLE_ID_MAX_LENGTH,
  NEWS_HEADLINE_MAX_LENGTH,
  NEWS_ARTICLE_URL_MAX_LENGTH,
  NEWS_IMAGE_URL_MAX_LENGTH,
  NEWS_IMAGE_DIMENSION_MAX,
} from './news/news.patterns';
export {
  InvalidNewsRequestError,
  InvalidNewsArticleError,
  isNewsSourceId,
  validateNewsRequest,
  validateNewsArticle,
  isNewsArticleImage,
} from './news/news.validation';
