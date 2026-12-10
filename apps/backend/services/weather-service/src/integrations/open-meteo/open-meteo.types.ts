export interface OpenMeteoForecastResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  current: unknown;
  hourly: unknown;
  daily: unknown;
  [key: string]: unknown;
}

export interface OpenMeteoAirQualityResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  current: unknown;
  current_units: unknown;
  [key: string]: unknown;
}
