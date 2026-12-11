import { Injectable, computed, signal } from '@angular/core';

import { SavedLocation } from '../location/location';
import { sameLocality } from '../location/location-identity';

export interface FavoriteEntry {
  readonly location: SavedLocation;
}

/** Bounds storage and batch weather requests; documented in the FE-02C.4.1C report. */
export const FAVORITES_LIMIT = 20;

/** The dashboard shows at most this many favorites; the Favorites page shows every one. */
export const DASHBOARD_FAVORITES_LIMIT = 4;

/** The single authoritative saved-city collection shared by the dashboard, page and drawer. */
@Injectable({ providedIn: 'root' })
export class FavoritesStore {
  private readonly state = signal<readonly FavoriteEntry[]>([]);
  readonly entries = this.state.asReadonly();
  readonly dashboardEntries = computed(() => this.state().slice(0, DASHBOARD_FAVORITES_LIMIT));
  readonly full = computed(() => this.state().length >= FAVORITES_LIMIT);

  /** The saved favorite denoting the same settlement as the location, if any. */
  find(location: SavedLocation): FavoriteEntry | undefined {
    return this.state().find((entry) => sameLocality(entry.location, location));
  }

  /**
   * Adds a new favorite shown on the dashboard. A location equivalent to a saved one (the same
   * settlement found by search and by position) and additions beyond the limit are ignored.
   */
  add(location: SavedLocation): boolean {
    if (this.find(location) || this.full()) {
      return false;
    }

    this.state.update((entries) => [...entries, { location }]);

    return true;
  }

  /** Replaces saved favorites with a richer copy of the same location, keeping their order. */
  refine(location: SavedLocation): void {
    if (!this.state().some((entry) => entry.location.id === location.id)) {
      return;
    }

    this.state.update((entries) =>
      entries.map((entry) => (entry.location.id === location.id ? { location } : entry)),
    );
  }

  remove(id: string): void {
    this.state.update((entries) => entries.filter((entry) => entry.location.id !== id));
  }

  /**
   * Moves a favorite to another position of the saved order, which the dashboard follows. Moves
   * to the same or an out-of-range position are ignored.
   */
  move(from: number, to: number): boolean {
    const entries = this.state();
    const moved = entries[from];

    if (!moved || from === to || to < 0 || to >= entries.length) {
      return false;
    }

    const rest = entries.filter((_, index) => index !== from);

    this.state.set([...rest.slice(0, to), moved, ...rest.slice(to)]);

    return true;
  }

  /**
   * Replaces the collection from validated storage. Entries equivalent to an earlier one are
   * dropped, so the first occurrence keeps its position; entries without reliable evidence of
   * equivalence are all kept.
   */
  restore(entries: readonly FavoriteEntry[]): void {
    const unique: FavoriteEntry[] = [];

    for (const entry of entries) {
      const duplicate = unique.some((kept) => sameLocality(kept.location, entry.location));

      if (!duplicate && unique.length < FAVORITES_LIMIT) {
        unique.push(entry);
      }
    }

    this.state.set(unique);
  }
}
