import { WeatherIcon } from '../weather-icon';

export type ForecastMeasure = 'temperature' | 'precipitation';

export interface ForecastDay {
  readonly date: string;
  readonly label: string;
  readonly dateLabel: string;
  readonly icon: WeatherIcon;
  readonly condition: string;
  readonly maximum: number | null;
  readonly minimum: number | null;
  /** Millimetres. */
  readonly precipitation: number | null;
  /** Highest hourly probability, in percent. */
  readonly probability: number | null;
}
