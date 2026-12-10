import { computed, inject, Injectable } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  catchError,
  exhaustMap,
  forkJoin,
  map,
  Observable,
  of,
  scan,
  startWith,
  Subject,
  switchMap,
  tap,
} from 'rxjs';

import type { CurrentWeatherSummary, WeatherBatchItem } from '@weather-news/contracts';

import { WEATHER_BATCH_LIMIT } from '../core/contract-constants';
import { isStale, RefreshTriggers } from '../core/refresh-triggers';
import { SavedLocation } from '../location/location';
import { WEATHER_REFRESH_MS } from '../weather/dashboard-weather';
import { WeatherApi } from '../weather/weather-api';
import { FavoritesStore } from './favorites-store';

export type FavoriteWeatherState =
  | { readonly status: 'loading' }
  | { readonly status: 'available'; readonly summary: CurrentWeatherSummary }
  | { readonly status: 'unavailable' };

export type FavoriteSummaries = ReadonlyMap<string, FavoriteWeatherState>;

/** Outcome of one batch request: per-location results, or null when the whole request failed. */
interface BatchOutcome {
  readonly locations: readonly SavedLocation[];
  readonly results: readonly WeatherBatchItem[] | null;
}

/** Splits locations into request-sized groups, preserving order. */
export function batches<T>(items: readonly T[], size = WEATHER_BATCH_LIMIT): T[][] {
  const groups: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }

  return groups;
}

/**
 * Applies batch outcomes to the previous summaries for the requested locations. A failed or
 * unavailable result keeps earlier valid weather; only locations without it become unavailable.
 */
export function reduceSummaries(
  previous: FavoriteSummaries,
  locations: readonly SavedLocation[],
  outcomes: readonly BatchOutcome[],
): FavoriteSummaries {
  const next = new Map<string, FavoriteWeatherState>();
  const results = new Map<string, WeatherBatchItem | null>();

  for (const outcome of outcomes) {
    outcome.locations.forEach((location, index) =>
      results.set(location.id, outcome.results?.[index] ?? null),
    );
  }

  for (const location of locations) {
    const result = results.get(location.id);
    const earlier = previous.get(location.id);

    if (result?.status === 'available') {
      next.set(location.id, { status: 'available', summary: result.data });
    } else if (earlier?.status === 'available') {
      next.set(location.id, earlier);
    } else {
      next.set(location.id, { status: 'unavailable' });
    }
  }

  return next;
}

/**
 * Owns current-weather summaries for favorites shown on the dashboard. Hidden favorites are never
 * requested and no request is made without visible favorites. Root scope keeps summaries while
 * the user visits other routes.
 */
@Injectable({ providedIn: 'root' })
export class FavoriteWeather {
  private readonly api = inject(WeatherApi);
  private readonly store = inject(FavoritesStore);
  private readonly refresh = inject(RefreshTriggers);
  private readonly retries = new Subject<void>();
  private loadedAt = 0;

  private readonly locations = computed(
    () => this.store.visibleEntries().map((entry) => entry.location),
    {
      equal: (a, b) => a.length === b.length && a.every((location, i) => location.id === b[i]?.id),
    },
  );

  readonly summaries = toSignal(this.summaryStates(), {
    initialValue: new Map() as FavoriteSummaries,
  });

  /** True when at least one visible favorite has no weather to show. */
  readonly hasUnavailable = computed(() =>
    [...this.summaries().values()].some((state) => state.status === 'unavailable'),
  );

  retry(): void {
    this.retries.next();
  }

  private summaryStates(): Observable<FavoriteSummaries> {
    let latest: FavoriteSummaries = new Map();

    return toObservable(this.locations).pipe(
      switchMap((locations) =>
        locations.length
          ? this.refreshTriggers(locations, latest).pipe(
              exhaustMap(() => this.load(locations)),
              scan(
                (previous: FavoriteSummaries, outcomes) =>
                  outcomes ? reduceSummaries(previous, locations, outcomes) : previous,
                latest,
              ),
            )
          : of(new Map() as FavoriteSummaries),
      ),
      tap((summaries) => {
        latest = summaries;
      }),
    );
  }

  /**
   * Loads at once unless every location already has fresh weather (for example after hiding a
   * favorite), then follows the shared refresh policy.
   */
  private refreshTriggers(
    locations: readonly SavedLocation[],
    known: FavoriteSummaries,
  ): Observable<void> {
    const covered = locations.every((location) => known.get(location.id)?.status === 'available');

    return this.refresh.watch({
      cadenceMs: WEATHER_REFRESH_MS,
      loadedAt: () => this.loadedAt,
      immediate: !covered || isStale(this.loadedAt, WEATHER_REFRESH_MS),
      retries: this.retries,
    });
  }

  /** Emits null when the load starts (keeping current summaries), then every batch outcome. */
  private load(locations: readonly SavedLocation[]): Observable<readonly BatchOutcome[] | null> {
    const requests = batches(locations).map((group) =>
      this.api.currentBatch(group).pipe(
        map((results): BatchOutcome => ({ locations: group, results })),
        catchError(() => of<BatchOutcome>({ locations: group, results: null })),
      ),
    );

    return forkJoin(requests).pipe(
      tap((outcomes) => {
        if (outcomes.some((outcome) => outcome.results)) {
          this.loadedAt = Date.now();
        }
      }),
      startWith(null),
    );
  }
}
