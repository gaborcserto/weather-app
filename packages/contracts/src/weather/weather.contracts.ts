import type { DataFreshness } from '../common/freshness.contracts';
import type { GeographicCoordinates } from '../common/geographic.contracts';
import type { UnitSystem, WeatherUnitProfile } from './weather.units';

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

/** Reported precipitation intensity; null for dry conditions or when the source does not grade it. */
export type PrecipitationIntensity = 'light' | 'moderate' | 'heavy';

export interface WeatherConditionInfo {
  condition: WeatherCondition;
  intensity: PrecipitationIntensity | null;
  isDay: boolean | null;
}

export interface PressureSample {
  /** ISO 8601 UTC instant the value applies to. */
  time: string;
  /** Mean sea-level pressure in the profile's pressure unit. */
  pressure: number;
}

export interface CurrentWeather {
  temperature: number | null;
  apparentTemperature: number | null;
  relativeHumidityPercent: number | null;
  dewPoint: number | null;
  pressure: number | null;
  // The six hours before and including the last full hour at or before observedAt, oldest first;
  // unreported hours are omitted.
  pressureHistory: PressureSample[];
  windSpeed: number | null;
  windDirectionDegrees: number | null;
  windGust: number | null;
  cloudCoverPercent: number | null;
  /** Total accumulated during the interval ending at observedAt. */
  precipitation: number | null;
  precipitationIntervalSeconds: number | null;
  visibility: number | null;
  /** UV index at observedAt; the daily maximum is DailyForecast.maximumUvIndex. */
  uvIndex: number | null;
  weather: WeatherConditionInfo;
  observedAt: string;
}

// European Air Quality Index scale; concentrations use the profile's concentration unit.
export interface AirQuality {
  europeanAqi: number | null;
  pm2_5: number | null;
  pm10: number | null;
  nitrogenDioxide: number | null;
  ozone: number | null;
  observedAt: string;
}

export interface DailyForecast {
  date: string;
  /** Inclusive start and exclusive end of the aggregation as UTC instants. */
  aggregationStart: string;
  aggregationEnd: string;
  minimumTemperature: number | null;
  maximumTemperature: number | null;
  precipitation: number | null;
  maximumHourlyPrecipitationProbabilityPercent: number | null;
  weather: WeatherConditionInfo;
  /** Absolute instants in ISO 8601 UTC. */
  sunrise: string | null;
  sunset: string | null;
  maximumUvIndex: number | null;
}

/** Solar events of the local date before the forecast, used only to place the sun arc after midnight. */
export interface PrecedingSolarDay {
  date: string;
  /** Absolute instants in ISO 8601 UTC. */
  sunrise: string | null;
  sunset: string | null;
}

export type WeatherUnavailableReason =
  | 'NO_DATA'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_INVALID_RESPONSE'
  | 'INTERNAL_ERROR';

export type WeatherSection<T> =
  | { status: 'available'; data: T; freshness: DataFreshness }
  | { status: 'unavailable'; reason: WeatherUnavailableReason };

export interface WeatherResponse {
  unitSystem: UnitSystem;
  units: WeatherUnitProfile;
  location: WeatherLocationContext;
  current: WeatherSection<CurrentWeather>;
  forecast: WeatherSection<DailyForecast[]>;
  /** The local date before the forecast; kept out of the forecast period and its chart. */
  precedingDay: WeatherSection<PrecedingSolarDay>;
  /** Optional enrichment: its unavailability never makes the other sections unavailable. */
  airQuality: WeatherSection<AirQuality>;
}

export interface CurrentWeatherSummary {
  unitSystem: UnitSystem;
  units: WeatherUnitProfile;
  location: WeatherLocationContext;
  temperature: number | null;
  weather: WeatherConditionInfo;
  observedAt: string;
  freshness: DataFreshness;
}

export interface WeatherLocationRequest extends GeographicCoordinates {
  unitSystem?: UnitSystem;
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
  | { status: 'available'; data: CurrentWeatherSummary }
  | { status: 'unavailable'; reason: WeatherUnavailableReason };

export interface WeatherBatchResponse {
  results: WeatherBatchItem[];
}
