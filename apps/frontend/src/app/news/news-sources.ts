import { Injectable, computed, signal } from '@angular/core';

import type { NewsSource, NewsSourceRegion } from '@weather-news/contracts';

import { NEWS_SOURCE_REGIONS, NEWS_SOURCE_SELECTION_LIMIT } from '../core/contract-constants';

/** "all" means every enabled source, never every available publisher. */
export type NewsFilter = 'all' | string;

export interface NewsSourceGroup {
  readonly region: NewsSourceRegion;
  readonly sources: readonly NewsSource[];
}

/**
 * Keeps three concepts apart: the catalog of sources the backend makes available, the user's
 * enabled-source preference, and the active presentation filter. The preference is ordered by
 * selection: enabling appends, disabling removes without reordering the rest. Source lists keep the
 * catalog's order; the presentation filter follows the selection order.
 */
@Injectable({ providedIn: 'root' })
export class NewsSources {
  private readonly catalogState = signal<readonly NewsSource[]>([]);
  private readonly enabledState = signal<readonly string[]>([]);
  private readonly filterState = signal<NewsFilter>('all');

  readonly catalog = this.catalogState.asReadonly();
  /**
   * Stored preference in selection order; may contain IDs the current catalog no longer offers,
   * which are kept so a temporarily missing source returns in its place.
   */
  readonly enabledIds = this.enabledState.asReadonly();
  readonly limit = NEWS_SOURCE_SELECTION_LIMIT;

  /** Enabled sources that are actually available, in selection order. */
  readonly enabledSources = computed(() => {
    const available = new Map(this.catalogState().map((source) => [source.id, source]));

    return this.enabledState().flatMap((id) => available.get(id) ?? []);
  });

  readonly limitReached = computed(() => this.enabledSources().length >= this.limit);

  readonly groups = computed<readonly NewsSourceGroup[]>(() =>
    NEWS_SOURCE_REGIONS.map((region) => ({
      region,
      sources: this.catalogState().filter((source) => source.region === region),
    })).filter((group) => group.sources.length > 0),
  );

  /** The filter resolved against the enabled sources; null when nothing is enabled. */
  readonly activeFilter = computed<NewsFilter | null>(() => {
    const sources = this.enabledSources();
    const requested = this.filterState();

    if (sources.length === 0) {
      return null;
    }

    if (sources.length === 1) {
      return sources[0]?.id ?? null;
    }

    return sources.some((source) => source.id === requested) ? requested : 'all';
  });

  isEnabled(id: string): boolean {
    return this.enabledState().includes(id);
  }

  setCatalog(sources: readonly NewsSource[]): void {
    this.catalogState.set(sources);
  }

  /** Enables an available source within the selection limit, or disables any source. */
  setEnabled(id: string, enabled: boolean): void {
    if (!enabled) {
      this.enabledState.update((ids) => ids.filter((existing) => existing !== id));

      return;
    }

    const available = this.catalogState().some((source) => source.id === id);

    if (available && !this.isEnabled(id) && !this.limitReached()) {
      this.enabledState.update((ids) => [...ids, id]);
    }
  }

  /** Restores a stored preference; reconciliation with the catalog happens in enabledSources. */
  restoreEnabled(ids: readonly string[]): void {
    this.enabledState.set(
      [...new Set(ids)]
        .filter((id) => id !== 'time' && id !== 'washington-post')
        .slice(0, this.limit),
    );
  }

  selectFilter(filter: NewsFilter): void {
    this.filterState.set(filter);
  }
}
