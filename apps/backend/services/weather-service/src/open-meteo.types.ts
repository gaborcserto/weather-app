export interface OpenMeteoForecastResponse {
  timezone: string;
  current: Record<string, number | string | null>;
  hourly: Record<string, Array<number | string | null>>;
  daily: Record<string, Array<number | string | null>>;
  [key: string]: unknown;
}
