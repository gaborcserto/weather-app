import { WeatherIcon } from '../weather-icon';

export type ForecastMeasure = 'temperature' | 'precipitation';

/** One forecast day in presentation units; null values are unavailable and never estimated. */
export interface ForecastDay {
  readonly date: string;
  /** Short weekday, such as "Wed". */
  readonly label: string;
  /** Short calendar date, such as "Dec 10". */
  readonly dateLabel: string;
  readonly icon: WeatherIcon;
  readonly condition: string;
  /** Rounded temperatures in the selected unit. */
  readonly maximum: number | null;
  readonly minimum: number | null;
  /** Millimetres. */
  readonly precipitation: number | null;
  /** Highest hourly probability, in percent. */
  readonly probability: number | null;
}
