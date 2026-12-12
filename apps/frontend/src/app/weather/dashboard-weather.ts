import { computed, inject, Injectable } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  catchError,
  distinctUntilChanged,
  exhaustMap,
  map,
  Observable,
  of,
  retry,
  scan,
  startWith,
  Subject,
  switchMap,
  take,
  tap,
  throwError,
} from 'rxjs';

import type { DailyCalendarResponse, WeatherResponse } from '@weather-news/contracts';

import { CalendarApi } from '../calendar/calendar-api';
import { Clock, localDate } from '../core/clock';
import { Connectivity } from '../core/connectivity';
import { ApiFailure, toApiFailure } from '../core/http/api-failure';
import { RefreshTriggers } from '../core/refresh-triggers';
import { SavedLocation } from '../location/location';
import { SelectedLocation } from '../location/selected-location';
import { WeatherApi } from './weather-api';

/** Refresh cadence while visible; the Gateway's own cache bounds provider traffic further. */
export const WEATHER_REFRESH_MS = 10 * 60_000;

export type DashboardWeatherState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly location: SavedLocation }
  | {
      readonly status: 'ready';
      readonly location: SavedLocation;
      readonly weather: WeatherResponse;
      readonly refreshing: boolean;
      /** Set when the latest refresh failed; the previous valid weather stays visible. */
      readonly failure: ApiFailure | null;
    }
  | { readonly status: 'error'; readonly location: SavedLocation; readonly failure: ApiFailure };

type LoadEvent =
  | { readonly kind: 'start' }
  | { readonly kind: 'success'; readonly weather: WeatherResponse }
  | { readonly kind: 'failure'; readonly failure: ApiFailure };

const IDLE: DashboardWeatherState = { status: 'idle' };

/** Applies one request lifecycle event; failures after a success keep the last valid weather. */
export function reduceWeather(
  state: DashboardWeatherState,
  event: LoadEvent,
  location: SavedLocation,
): DashboardWeatherState {
  const previous = state.status === 'ready' ? state : null;

  switch (event.kind) {
    case 'start':
      return previous ? { ...previous, refreshing: true } : { status: 'loading', location };
    case 'success':
      return {
        status: 'ready',
        location,
        weather: event.weather,
        refreshing: false,
        failure: null,
      };
    case 'failure':
      return previous
        ? { ...previous, refreshing: false, failure: event.failure }
        : { status: 'error', location, failure: event.failure };
  }
}

/**
 * Owns the dashboard's remote weather and calendar data for the selected location. The latest
 * selection replaces earlier requests; refreshes run while the page is visible and never discard
 * valid data. Root scope keeps the data while the user visits other routes.
 */
@Injectable({ providedIn: 'root' })
export class DashboardWeather {
  private readonly weatherApi = inject(WeatherApi);
  private readonly calendarApi = inject(CalendarApi);
  private readonly selected = inject(SelectedLocation);
  private readonly clock = inject(Clock);
  private readonly refresh = inject(RefreshTriggers);
  private readonly connectivity = inject(Connectivity);
  private readonly retries = new Subject<void>();
  /** Each successful weather load, which proves the Gateway answers again. */
  private readonly weatherLoads = new Subject<void>();
  /** Completion time of the last successful load, used to skip refreshes of fresh data. */
  private loadedAt = 0;

  readonly state = toSignal(this.weatherStates(), { initialValue: IDLE });

  /** The location's IANA zone: the weather response is authoritative, Geocoding is a fallback. */
  readonly timeZone = computed(() => {
    const state = this.state();

    if (state.status === 'idle') {
      return null;
    }

    return state.status === 'ready' ? state.weather.location.timezone : state.location.timezone;
  });

  private readonly calendarRequest = computed(
    () => {
      const location = this.selected.location();
      const zone = this.timeZone();
      const date = zone ? localDate(this.clock.now(), zone) : null;

      return location && date ? { date, countryCode: location.countryCode } : null;
    },
    // The clock ticks every minute; only a new local date or country needs a new request.
    { equal: (a, b) => a?.date === b?.date && a?.countryCode === b?.countryCode },
  );

  /** Name days and holidays for the location's current local date; null when unavailable. */
  readonly calendar = toSignal(this.calendars(), { initialValue: null });

  retry(): void {
    this.retries.next();
  }

  private weatherStates(): Observable<DashboardWeatherState> {
    return toObservable(this.selected.location).pipe(
      distinctUntilChanged((previous, next) => previous?.id === next?.id),
      switchMap((location) =>
        location
          ? this.refresh
              .watch({
                cadenceMs: WEATHER_REFRESH_MS,
                loadedAt: () => this.loadedAt,
                retries: this.retries,
              })
              .pipe(
                exhaustMap(() => this.load(location)),
                scan(
                  (state: DashboardWeatherState, event: LoadEvent) =>
                    reduceWeather(state, event, location),
                  { status: 'loading', location } as DashboardWeatherState,
                ),
              )
          : of(IDLE),
      ),
    );
  }

  private load(location: SavedLocation): Observable<LoadEvent> {
    return this.weatherApi.forecast(location).pipe(
      tap(() => {
        this.loadedAt = Date.now();
        this.weatherLoads.next();
      }),
      map((weather): LoadEvent => ({ kind: 'success', weather })),
      catchError((error: unknown) =>
        of<LoadEvent>({
          kind: 'failure',
          failure: toApiFailure(error, this.connectivity.online()),
        }),
      ),
      startWith<LoadEvent>({ kind: 'start' }),
    );
  }

  private calendars(): Observable<DailyCalendarResponse | null> {
    return toObservable(this.calendarRequest).pipe(
      switchMap((request) =>
        request
          ? this.calendarApi.day(request.date, request.countryCode).pipe(
              // A retryable failure is tried again after the next weather load, so name days
              // return with the weather once the backend recovers; until then there are none.
              retry({
                delay: (error: unknown) =>
                  toApiFailure(error, this.connectivity.online()).retryable
                    ? this.weatherLoads.pipe(take(1))
                    : throwError(() => error),
              }),
              catchError(() => of(null)),
              startWith(null),
            )
          : of(null),
      ),
    );
  }
}
