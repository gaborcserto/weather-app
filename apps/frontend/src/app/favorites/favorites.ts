import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { Clock } from '../core/clock';
import { LanguageService } from '../language.service';
import { TemperatureUnitPreference } from '../weather/temperature';
import { weatherIconPath } from '../weather/weather-icon';
import { favoriteCard } from './favorite-cards';
import { FavoriteWeather } from './favorite-weather';
import { FavoritesStore } from './favorites-store';

/** Dashboard section of compact cards for favorites selected for dashboard visibility. */
@Component({
  selector: 'app-favorites',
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
  readonly cards = computed(() => {
    const summaries = this.weather.summaries();
    const context = {
      now: this.clock.now(),
      unit: this.units.unit(),
      locale: this.locale.language(),
    };

    return this.store
      .visibleEntries()
      .map((entry) => favoriteCard(entry, summaries.get(entry.location.id), context));
  });
}
