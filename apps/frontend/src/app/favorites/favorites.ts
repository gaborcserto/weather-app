import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { Clock } from '../core/clock';
import { mediaQuery } from '../core/media-query';
import { LanguageService } from '../language.service';
import { localizedLocation } from '../location/location';
import { PlaceAttribution } from '../location/place-attribution';
import { SelectedLocation } from '../location/selected-location';
import { TemperatureUnitPreference } from '../weather/temperature';
import { weatherIconPath } from '../weather/weather-icon';
import { FavoriteAtmosphere } from './favorite-atmosphere';
import { favoriteCard } from './favorite-cards';
import { FavoriteWeather } from './favorite-weather';
import { FavoritesStore } from './favorites-store';

/**
 * Dashboard panel of compact cards for the first favorites selected for dashboard visibility, at
 * most `DASHBOARD_FAVORITES_LIMIT`, in the saved order, on the same panel surface as Forecast and
 * News. Choosing a card shows that location in
 * the dashboard above.
 */
@Component({
  selector: 'app-favorites',
  imports: [FavoriteAtmosphere, PlaceAttribution],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './favorites.html',
  styleUrl: './favorites.scss',
})
export class Favorites {
  readonly locale = inject(LanguageService);
  readonly iconPath = weatherIconPath;
  private readonly store = inject(FavoritesStore);
  readonly weather = inject(FavoriteWeather);
  private readonly clock = inject(Clock);
  private readonly units = inject(TemperatureUnitPreference);
  private readonly selected = inject(SelectedLocation);
  private readonly document = inject(DOCUMENT);
  readonly announcement = signal('');
  /** Shown cards include a place named from a device position, which needs attribution. */
  readonly positionNamed = computed(() =>
    this.store.dashboardEntries().some((entry) => entry.location.origin === 'position'),
  );
  readonly cards = computed(() => {
    const summaries = this.weather.summaries();
    const context = {
      now: this.clock.now(),
      unit: this.units.unit(),
      locale: this.locale.language(),
      text: this.locale.text(),
    };

    return this.store
      .dashboardEntries()
      .map((entry) => favoriteCard(entry, summaries.get(entry.location.id), context));
  });

  /** Selects a favorite and returns to the top of the dashboard, where its weather is shown. */
  open(id: string): void {
    const entry = this.store.entries().find((candidate) => candidate.location.id === id);

    if (!entry) {
      return;
    }

    this.selected.select(entry.location);
    this.announcement.set(
      this.locale.format('locationSelected', {
        name: localizedLocation(entry.location, this.locale.language()).name,
      }),
    );

    const reduced = mediaQuery(this.document, '(prefers-reduced-motion: reduce)')?.matches;

    this.document.defaultView?.scrollTo?.({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }
}
