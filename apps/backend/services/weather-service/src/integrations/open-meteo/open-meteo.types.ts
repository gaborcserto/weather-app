export interface OpenMeteoForecastResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  current: unknown;
  hourly: unknown;
  daily: unknown;
  [key: string]: unknown;
}
