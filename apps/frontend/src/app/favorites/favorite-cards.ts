import { localTimeReading } from '../core/clock';
import type { NumberReading, TimeReading } from '../core/machine-readable';
import { Messages } from '../i18n/messages.en';
import type { Language } from '../language.service';
import { locationCountry, localizedLocation } from '../location/location';
import { CONDITION_LABELS } from '../weather/current-presentation';
import { TemperatureUnit, temperatureReading } from '../weather/temperature';
import { weatherIcon, WeatherIcon } from '../weather/weather-icon';
import { favoriteAtmosphere, FavoriteAtmosphereView } from './favorite-atmosphere';
import { FavoriteWeatherState } from './favorite-weather';
import { FavoriteEntry } from './favorites-store';

export interface FavoriteCard {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly localTime: TimeReading | null;
  readonly temperature: NumberReading | null;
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
  /** The active language, which names the place and formats times. */
  readonly locale: Language;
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
  const place = localizedLocation(entry.location, context.locale);

  return {
    id: entry.location.id,
    name: place.name,
    detail: locationCountry(place),
    localTime: localTimeReading(context.now, timezone, context.locale),
    temperature: summary
      ? temperatureReading(summary.temperature, context.unit, context.locale)
      : null,
    icon,
    condition: summary ? context.text[CONDITION_LABELS[summary.weather.condition]] : null,
    status: weather?.status ?? 'loading',
    atmosphere: summary ? favoriteAtmosphere(summary.weather) : null,
  };
}
