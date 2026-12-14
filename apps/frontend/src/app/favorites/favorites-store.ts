import { Injectable, computed, signal } from '@angular/core';

import { SavedLocation } from '../location/location';
import { sameLocality } from '../location/location-identity';

export interface FavoriteEntry {
  readonly location: SavedLocation;
}

export const FAVORITES_LIMIT = 20;

export const DASHBOARD_FAVORITES_LIMIT = 4;

@Injectable({ providedIn: 'root' })
export class FavoritesStore {
  private readonly state = signal<readonly FavoriteEntry[]>([]);
  readonly entries = this.state.asReadonly();
  readonly dashboardEntries = computed(() => this.state().slice(0, DASHBOARD_FAVORITES_LIMIT));
  readonly full = computed(() => this.state().length >= FAVORITES_LIMIT);

  find(location: SavedLocation): FavoriteEntry | undefined {
    return this.state().find((entry) => sameLocality(entry.location, location));
  }

  // An equivalent location (the same settlement found by search and by position) is not added
  // again.
  add(location: SavedLocation): boolean {
    if (this.find(location) || this.full()) {
      return false;
    }

    this.state.update((entries) => [...entries, { location }]);

    return true;
  }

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

  // Equivalent duplicates are dropped, keeping the first; entries without reliable evidence of
  // equivalence are all kept.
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
