import { Injectable, computed, signal } from '@angular/core';

import { SavedLocation } from '../location/location';

export interface FavoriteEntry {
  readonly location: SavedLocation;
  /** Dashboard visibility; hiding a favorite never removes it from the saved collection. */
  readonly visible: boolean;
}

/** Bounds storage and batch weather requests; documented in the FE-02C.4.1C report. */
export const FAVORITES_LIMIT = 20;

/** The single authoritative saved-city collection shared by the dashboard, page and drawer. */
@Injectable({ providedIn: 'root' })
export class FavoritesStore {
  private readonly state = signal<readonly FavoriteEntry[]>([]);
  readonly entries = this.state.asReadonly();
  readonly visibleEntries = computed(() => this.state().filter((entry) => entry.visible));
  readonly full = computed(() => this.state().length >= FAVORITES_LIMIT);

  has(id: string): boolean {
    return this.state().some((entry) => entry.location.id === id);
  }

  /** Adds a new favorite shown on the dashboard; duplicates and additions beyond the limit are ignored. */
  add(location: SavedLocation): boolean {
    if (this.has(location.id) || this.full()) {
      return false;
    }

    this.state.update((entries) => [...entries, { location, visible: true }]);

    return true;
  }

  remove(id: string): void {
    this.state.update((entries) => entries.filter((entry) => entry.location.id !== id));
  }

  setVisible(id: string, visible: boolean): void {
    this.state.update((entries) =>
      entries.map((entry) => (entry.location.id === id ? { ...entry, visible } : entry)),
    );
  }

  /** Replaces the collection from validated storage, keeping the first entry for each identity. */
  restore(entries: readonly FavoriteEntry[]): void {
    const unique = new Map<string, FavoriteEntry>();

    for (const entry of entries) {
      if (!unique.has(entry.location.id) && unique.size < FAVORITES_LIMIT) {
        unique.set(entry.location.id, entry);
      }
    }

    this.state.set([...unique.values()]);
  }
}
