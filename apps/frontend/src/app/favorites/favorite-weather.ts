import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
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
  | {
      readonly status: 'available';
      readonly summary: CurrentWeatherSummary;
      /** When this summary arrived, in epoch milliseconds; it decides whether to reload it. */
      readonly receivedAt: number;
    }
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

/** Equal when both lists hold the same location identities, in any order. */
export function sameLocations(a: readonly SavedLocation[], b: readonly SavedLocation[]): boolean {
  const ids = new Set(a.map((location) => location.id));

  return a.length === b.length && b.every((location) => ids.has(location.id));
}

/** Weather received within one refresh cadence, which a load can reuse instead of requesting. */
function hasFreshWeather(state: FavoriteWeatherState | undefined, now: number): boolean {
  return state?.status === 'available' && now - state.receivedAt < WEATHER_REFRESH_MS;
}

/** Locations without fresh weather to show, such as a newly added or newly shown favorite. */
function withoutFreshWeather(
  locations: readonly SavedLocation[],
  known: FavoriteSummaries,
  now: number,
): readonly SavedLocation[] {
  return locations.filter((location) => !hasFreshWeather(known.get(location.id), now));
}

/** Weather of saved favorites outside the requested set, kept so a later view can reuse it. */
function retainedOutside(
  previous: FavoriteSummaries,
  locations: readonly SavedLocation[],
  saved: ReadonlySet<string>,
): Map<string, FavoriteWeatherState> {
  const requested = new Set(locations.map((location) => location.id));

  return new Map(
    [...previous].filter(
      ([id, state]) => saved.has(id) && !requested.has(id) && state.status === 'available',
    ),
  );
}

/** What a reduction needs besides the outcomes: saved favorite ids and the arrival time. */
export interface ReduceContext {
  readonly saved: ReadonlySet<string>;
  readonly now: number;
}

/**
 * Applies batch outcomes to the previous summaries for the requested locations. A failed or
 * unavailable result keeps earlier valid weather; only locations without it become unavailable.
 * Weather of other saved favorites is kept; removed favorites are dropped.
 */
export function reduceSummaries(
  previous: FavoriteSummaries,
  locations: readonly SavedLocation[],
  outcomes: readonly BatchOutcome[],
  context: ReduceContext,
): FavoriteSummaries {
  const next = retainedOutside(previous, locations, context.saved);
  const results = new Map<string, WeatherBatchItem | null>();

  for (const outcome of outcomes) {
    outcome.locations.forEach((location, index) =>
      results.set(location.id, outcome.results?.[index] ?? null),
    );
  }

  // A favorite removed while its request ran is not brought back.
  for (const location of locations.filter(({ id }) => context.saved.has(id))) {
    const result = results.get(location.id);
    const earlier = previous.get(location.id);

    if (result?.status === 'available') {
      next.set(location.id, { status: 'available', summary: result.data, receivedAt: context.now });
    } else if (earlier?.status === 'available') {
      next.set(location.id, earlier);
    } else {
      next.set(location.id, { status: 'unavailable' });
    }
  }

  return next;
}

/**
 * Owns current-weather summaries for favorites. The dashboard requests only favorites shown on it;
 * while a view such as the Favorites page includes hidden favorites, they are requested too. No
 * request is made without favorites to show. Root scope keeps summaries across routes, so each
 * view reuses weather another one already received.
 */
@Injectable({ providedIn: 'root' })
export class FavoriteWeather {
  private readonly api = inject(WeatherApi);
  private readonly store = inject(FavoritesStore);
  private readonly refresh = inject(RefreshTriggers);
  private readonly retries = new Subject<void>();
  private loadedAt = 0;
  /** Number of live views that show hidden favorites too. */
  private readonly includingHidden = signal(0);

  /**
   * The requested set: every favorite while a view includes hidden ones, otherwise the ones the
   * dashboard shows. Reordering within the same set keeps it equal, so it never triggers a request;
   * a reorder that brings another favorite onto the dashboard requests only that one.
   */
  private readonly locations = computed(
    () =>
      (this.includingHidden() ? this.store.entries() : this.store.dashboardEntries()).map(
        (entry) => entry.location,
      ),
    { equal: sameLocations },
  );

  readonly summaries = toSignal(this.summaryStates(), {
    initialValue: new Map() as FavoriteSummaries,
  });

  /** True when at least one requested favorite has no weather to show. */
  readonly hasUnavailable = computed(() => {
    const summaries = this.summaries();

    return this.locations().some(
      (location) => summaries.get(location.id)?.status === 'unavailable',
    );
  });

  retry(): void {
    this.retries.next();
  }

  /**
   * Requests hidden favorites too until the calling view is destroyed; the Favorites page calls it
   * from its injection context. Afterwards refreshes cover the dashboard's favorites again.
   */
  includeHidden(destroyRef = inject(DestroyRef)): void {
    this.includingHidden.update((count) => count + 1);
    destroyRef.onDestroy(() => this.includingHidden.update((count) => count - 1));
  }

  private savedIds(): ReadonlySet<string> {
    return new Set(this.store.entries().map((entry) => entry.location.id));
  }

  private summaryStates(): Observable<FavoriteSummaries> {
    let latest: FavoriteSummaries = new Map();

    return toObservable(this.locations).pipe(
      switchMap((locations) => {
        if (!locations.length) {
          return of<FavoriteSummaries>(retainedOutside(latest, locations, this.savedIds()));
        }

        // While earlier weather is fresh, the first load fetches only favorites without fresh
        // weather, so adding or showing one does not reload the others; later triggers refresh
        // the whole requested set.
        const first = isStale(this.loadedAt, WEATHER_REFRESH_MS)
          ? locations
          : withoutFreshWeather(locations, latest, Date.now());

        return this.refreshTriggers(locations, latest).pipe(
          exhaustMap((_, index) => this.load(index === 0 && first.length ? first : locations)),
          scan(
            (previous: FavoriteSummaries, outcomes) =>
              outcomes
                ? reduceSummaries(previous, locations, outcomes, {
                    saved: this.savedIds(),
                    now: Date.now(),
                  })
                : previous,
            latest,
          ),
        );
      }),
      tap((summaries) => {
        latest = summaries;
      }),
    );
  }

  /**
   * Loads at once unless every location already has fresh weather (for example after hiding a
   * favorite or leaving the Favorites page), then follows the shared refresh policy.
   */
  private refreshTriggers(
    locations: readonly SavedLocation[],
    known: FavoriteSummaries,
  ): Observable<void> {
    const covered = withoutFreshWeather(locations, known, Date.now()).length === 0;

    return this.refresh.watch({
      cadenceMs: WEATHER_REFRESH_MS,
      loadedAt: () => this.loadedAt,
      immediate: !covered || isStale(this.loadedAt, WEATHER_REFRESH_MS),
      retries: this.retries,
    });
  }

  /**
   * Emits null when the load starts (keeping current summaries), then every batch outcome. Only a
   * load covering every requested favorite counts as the refresh that `loadedAt` records.
   */
  private load(locations: readonly SavedLocation[]): Observable<readonly BatchOutcome[] | null> {
    const complete = sameLocations(locations, this.locations());
    const requests = batches(locations).map((group) =>
      this.api.currentBatch(group).pipe(
        map((results): BatchOutcome => ({ locations: group, results })),
        catchError(() => of<BatchOutcome>({ locations: group, results: null })),
      ),
    );

    return forkJoin(requests).pipe(
      tap((outcomes) => {
        if (complete && outcomes.some((outcome) => outcome.results)) {
          this.loadedAt = Date.now();
        }
      }),
      startWith(null),
    );
  }
}
