import type { WeatherCondition } from '@weather-news/contracts';

/** Locally hosted Meteocons assets; paths are built only from this closed set, never from API data. */
export type WeatherIcon =
  | 'clear-day'
  | 'clear-night'
  | 'partly-cloudy-day'
  | 'partly-cloudy-night'
  | 'overcast'
  // A single cloud for illustrations; no weather condition maps to it.
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'sleet'
  | 'snow'
  | 'thunderstorms';

const FIXED_ICONS: Readonly<
  Record<Exclude<WeatherCondition, 'clear' | 'partly-cloudy'>, WeatherIcon>
> = {
  overcast: 'overcast',
  fog: 'fog',
  drizzle: 'drizzle',
  'freezing-drizzle': 'sleet',
  rain: 'rain',
  'rain-showers': 'rain',
  'freezing-rain': 'sleet',
  snow: 'snow',
  'snow-showers': 'snow',
  thunderstorm: 'thunderstorms',
  'thunderstorm-hail': 'thunderstorms',
  // Unknown conditions use a neutral cloud rather than implying clear or severe weather.
  unknown: 'overcast',
};

/** Maps the application condition and observed day state; an unknown day state is shown as day. */
export function weatherIcon(condition: WeatherCondition, isDay: boolean | null): WeatherIcon {
  const night = isDay === false;

  switch (condition) {
    case 'clear':
      return night ? 'clear-night' : 'clear-day';
    case 'partly-cloudy':
      return night ? 'partly-cloudy-night' : 'partly-cloudy-day';
    default:
      return FIXED_ICONS[condition];
  }
}

export function weatherIconPath(icon: WeatherIcon): string {
  return `weather-icons/${icon}.svg`;
}
