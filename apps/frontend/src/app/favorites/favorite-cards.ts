import { formatLocalTime } from '../core/clock';
import { Messages } from '../i18n/messages.en';
import { locationDetail } from '../location/location';
import { CONDITION_LABELS } from '../weather/current-presentation';
import { formatTemperature, TemperatureUnit } from '../weather/temperature';
import { weatherIcon, WeatherIcon } from '../weather/weather-icon';
import { favoriteAtmosphere, FavoriteAtmosphereView } from './favorite-atmosphere';
import { FavoriteWeatherState } from './favorite-weather';
import { FavoriteEntry } from './favorites-store';

export interface FavoriteCard {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly localTime: string | null;
  readonly temperature: string | null;
  readonly icon: WeatherIcon | null;
  /** The localized condition, as the current-weather panel names it. */
  readonly condition: string | null;
  readonly status: FavoriteWeatherState['status'];
  /** Weather tint of the card; null shows the neutral card surface. */
  readonly atmosphere: FavoriteAtmosphereView | null;
}

export interface FavoriteCardContext {
  readonly now: number;
  readonly unit: TemperatureUnit;
  readonly locale: string;
  readonly text: Messages;
}

/**
 * Presentation of one favorite for both the dashboard card and the Favorites page row, so they
 * share formatting: name and detail always, weather only when it is available.
 */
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
    condition: summary ? context.text[CONDITION_LABELS[summary.weather.condition]] : null,
    status: weather?.status ?? 'loading',
    atmosphere: summary ? favoriteAtmosphere(summary.weather) : null,
  };
}
