import { formatLocalTime } from '../core/clock';
import { locationDetail } from '../location/location';
import { formatTemperature, TemperatureUnit } from '../weather/temperature';
import { weatherIcon, WeatherIcon } from '../weather/weather-icon';
import { FavoriteWeatherState } from './favorite-weather';
import { FavoriteEntry } from './favorites-store';

export interface FavoriteCard {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly localTime: string | null;
  readonly temperature: string | null;
  readonly icon: WeatherIcon | null;
  readonly status: FavoriteWeatherState['status'];
  /** Restrained illustration tone for the compact card. */
  readonly tone: 'day' | 'night' | 'cloudy';
}

export interface FavoriteCardContext {
  readonly now: number;
  readonly unit: TemperatureUnit;
  readonly locale: string;
}

const CLOUDY_ICONS: ReadonlySet<WeatherIcon> = new Set([
  'overcast',
  'fog',
  'drizzle',
  'rain',
  'sleet',
  'snow',
  'thunderstorms',
]);

function cardTone(icon: WeatherIcon | null, isDay: boolean | null): FavoriteCard['tone'] {
  if (isDay === false) {
    return 'night';
  }

  return icon && CLOUDY_ICONS.has(icon) ? 'cloudy' : 'day';
}

export function favoriteCard(
  entry: FavoriteEntry,
  weather: FavoriteWeatherState | undefined,
  context: FavoriteCardContext,
): FavoriteCard {
  const summary = weather?.status === 'available' ? weather.summary : null;
  const icon = summary ? weatherIcon(summary.weather.condition, summary.weather.isDay) : null;
  const timezone = summary?.location.timezone ?? entry.location.timezone;

  return {
    id: entry.location.id,
    name: entry.location.name,
    detail: locationDetail(entry.location),
    localTime: formatLocalTime(context.now, timezone, context.locale),
    temperature: summary
      ? formatTemperature(summary.temperature, context.unit, context.locale)
      : null,
    icon,
    status: weather?.status ?? 'loading',
    tone: cardTone(icon, summary?.weather.isDay ?? null),
  };
}
