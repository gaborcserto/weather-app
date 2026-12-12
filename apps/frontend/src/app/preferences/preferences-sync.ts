import { DOCUMENT } from '@angular/common';
import {
  EnvironmentProviders,
  effect,
  inject,
  Injectable,
  Injector,
  provideAppInitializer,
  untracked,
} from '@angular/core';

import { FavoritesStore } from '../favorites/favorites-store';
import { LanguageService } from '../language.service';
import { SelectedLocation } from '../location/selected-location';
import { NewsSources } from '../news/news-sources';
import { ThemeService } from '../theme.service';
import { TemperatureUnitPreference } from '../weather/temperature';
import { DEFAULT_PREFERENCES, Preferences, readPreferences, writePreferences } from './preferences';

/**
 * The single bridge between preference stores and localStorage: restores every store once at
 * startup, then writes one versioned document whenever any persisted preference changes. Stores
 * stay storage-agnostic, and storage failures (private mode, quota) never break the application:
 * without storage the defaults are restored and nothing is written.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesSync {
  private readonly injector = inject(Injector);
  private readonly language = inject(LanguageService);
  private readonly theme = inject(ThemeService);
  private readonly temperature = inject(TemperatureUnitPreference);
  private readonly selected = inject(SelectedLocation);
  private readonly favorites = inject(FavoritesStore);
  private readonly news = inject(NewsSources);
  private readonly storage = availableStorage(inject(DOCUMENT).defaultView);

  start(): void {
    const storage = this.storage;

    if (!storage) {
      this.restore(DEFAULT_PREFERENCES);

      return;
    }

    this.restore(readPreferences(storage));

    effect(
      () => {
        const snapshot = this.snapshot();

        untracked(() => {
          try {
            writePreferences(storage, snapshot);
          } catch {
            // Quota or access errors leave the in-memory preferences authoritative.
          }
        });
      },
      { injector: this.injector },
    );
  }

  private restore(preferences: Preferences): void {
    if (preferences.language) {
      this.language.setLanguage(preferences.language);
    }

    this.theme.setPreference(preferences.theme);
    this.temperature.unit.set(preferences.temperatureUnit);
    this.selected.select(preferences.lastLocation);
    this.favorites.restore(preferences.favorites);
    this.news.restoreEnabled(preferences.newsSources);
  }

  private snapshot(): Preferences {
    return {
      language: this.language.chosen(),
      theme: this.theme.preference(),
      temperatureUnit: this.temperature.unit(),
      lastLocation: this.selected.location(),
      favorites: this.favorites.entries(),
      newsSources: this.news.enabledIds(),
    };
  }
}

function availableStorage(window: Window | null): Storage | null {
  try {
    return window?.localStorage ?? null;
  } catch {
    // Accessing localStorage throws when storage is blocked by browser policy.
    return null;
  }
}

export function providePreferences(): EnvironmentProviders {
  return provideAppInitializer(() => inject(PreferencesSync).start());
}
