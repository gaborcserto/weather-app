import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowRight, lucideGripVertical, lucideTrash2 } from '@ng-icons/lucide';

import { Clock } from '../core/clock';
import { LanguageService } from '../language.service';
import { localizedLocation, SavedLocation } from '../location/location';
import { PlaceAttribution } from '../location/place-attribution';
import { SelectedLocation } from '../location/selected-location';
import { TemperatureUnitPreference } from '../weather/temperature';
import { weatherIconPath } from '../weather/weather-icon';
import { FavoriteAtmosphere } from './favorite-atmosphere';
import { favoriteCard } from './favorite-cards';
import { FavoriteWeather } from './favorite-weather';
import { DASHBOARD_FAVORITES_LIMIT, FavoritesStore } from './favorites-store';

/** The position a reorder key moves an item to, or null for other keys. */
export function keyboardTarget(key: string, index: number, count: number): number | null {
  switch (key) {
    case 'ArrowUp':
      return index - 1;
    case 'ArrowDown':
      return index + 1;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/**
 * Manages saved favorites as compact weather cards: opening and removal are distinct actions, and
 * the order is changed by dragging a card's handle or with the
 * arrow keys on it. Weather comes from the shared favorites owner, which also requests favorites
 * hidden from the dashboard while this view exists.
 */
@Component({
  selector: 'app-favorites-manager',
  imports: [CdkDrag, CdkDragHandle, CdkDropList, FavoriteAtmosphere, NgIcon, PlaceAttribution],
  providers: [provideIcons({ lucideArrowRight, lucideGripVertical, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './favorites-manager.html',
  styleUrl: './favorites-manager.scss',
})
export class FavoritesManager {
  readonly locale = inject(LanguageService);
  readonly store = inject(FavoritesStore);
  readonly weather = inject(FavoriteWeather);
  readonly iconPath = weatherIconPath;
  private readonly clock = inject(Clock);
  private readonly units = inject(TemperatureUnitPreference);
  private readonly selected = inject(SelectedLocation);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  readonly announcement = signal('');
  /** Every saved favorite with its card presentation, in the saved order. */
  readonly rows = computed(() => {
    const summaries = this.weather.summaries();
    const context = {
      now: this.clock.now(),
      unit: this.units.unit(),
      locale: this.locale.language(),
      text: this.locale.text(),
    };

    return this.store.entries().map((entry) => ({
      entry,
      card: favoriteCard(entry, summaries.get(entry.location.id), context),
    }));
  });
  /** The list includes a place named from a device position, which needs attribution. */
  readonly positionNamed = computed(() =>
    this.store.entries().some((entry) => entry.location.origin === 'position'),
  );
  readonly reorderable = computed(() => this.store.entries().length > 1);
  readonly dashboardLimit = DASHBOARD_FAVORITES_LIMIT;
  readonly beyondDashboard = computed(
    () => this.store.entries().length > DASHBOARD_FAVORITES_LIMIT,
  );

  constructor() {
    this.weather.includeHidden();
  }

  handleId(location: SavedLocation): string {
    return `favorite-handle-${location.id.replace(/[^\w-]/g, '_')}`;
  }

  /** The place name in the active language, for labels and announcements. */
  placeName(location: SavedLocation): string {
    return localizedLocation(location, this.locale.language()).name;
  }

  open(location: SavedLocation): void {
    this.selected.select(location);
    void this.router.navigateByUrl('/');
  }

  remove(location: SavedLocation, row: HTMLElement): void {
    const next = row.nextElementSibling ?? row.previousElementSibling;

    this.store.remove(location.id);
    this.announcement.set(
      this.locale.format('favoriteRemoved', { name: this.placeName(location) }),
    );
    // Keep keyboard focus within the list instead of losing it with the removed row.
    next?.querySelector<HTMLElement>('input, button')?.focus();
  }

  /** Persists only the final position of a drag; intermediate positions are never stored. */
  drop(event: CdkDragDrop<unknown>): void {
    this.reorder(event.previousIndex, event.currentIndex, false);
  }

  /**
   * Resolves the row's position from the store at key time: rapid presses can arrive before the
   * re-render, when a template index would still name the previous position.
   */
  onHandleKeydown(event: KeyboardEvent, location: SavedLocation): void {
    const entries = this.store.entries();
    const index = entries.findIndex((entry) => entry.location.id === location.id);
    const target = keyboardTarget(event.key, index, entries.length);

    if (index < 0 || target === null) {
      return;
    }

    // Arrow keys and Home/End would otherwise scroll the page.
    event.preventDefault();
    this.reorder(index, target, true);
  }

  private reorder(from: number, to: number, keepFocus: boolean): void {
    const moved = this.store.entries()[from]?.location;

    if (!moved || !this.store.move(from, to)) {
      return;
    }

    this.announcement.set(
      this.locale.format('favoriteMoved', {
        name: this.placeName(moved),
        position: to + 1,
        total: this.store.entries().length,
      }),
    );

    if (keepFocus) {
      // Re-rendering moves the row's element, which drops focus; return it to the handle.
      afterNextRender(() => this.document.getElementById(this.handleId(moved))?.focus(), {
        injector: this.injector,
      });
    }
  }
}
