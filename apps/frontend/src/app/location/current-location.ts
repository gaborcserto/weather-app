import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  defer,
  firstValueFrom,
  from,
  map,
  Observable,
  of,
  race,
  switchMap,
  throwError,
} from 'rxjs';

import { ApiFailure } from '../core/http/api-failure';
import { LanguageService } from '../language.service';
import { GeocodingApi } from './geocoding-api';
import { SavedLocation, toSavedLocation } from './location';
import { SelectedLocation } from './selected-location';

export type GeolocationFailure =
  | 'unsupported'
  | 'insecure'
  | 'denied'
  /** The permission prompt was closed without a decision, so asking again is meaningful. */
  | 'dismissed'
  | 'unavailable'
  | 'timeout'
  | 'not-found'
  | 'failed'
  | 'offline';

export type GeolocationOutcome =
  | { readonly status: 'located'; readonly location: SavedLocation }
  | { readonly status: 'failed'; readonly reason: GeolocationFailure }
  /** A request was already running, or a newer selection replaced the location meanwhile. */
  | { readonly status: 'ignored' };

/**
 * One coarse reading: no GPS warm-up, no tracking, and a recent cached fix is good enough. Browsers
 * start the timeout only once permission is granted, so it bounds acquisition, never the prompt.
 */
export const POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 5 * 60_000,
};

/**
 * Decimal places kept from the device position: about 1.1 km, finer than the weather model grid.
 * The precise position is never sent to the Gateway or stored, and nearby readings share one
 * location identity and one reverse-geocoding cache entry.
 */
export const POSITION_DECIMALS = 2;

class PositionError extends Error {
  constructor(readonly reason: GeolocationFailure) {
    super(reason);
  }
}

/** GeolocationPositionError codes, which are fixed by the Geolocation API specification. */
const PERMISSION_DENIED = 1;
const TIMEOUT = 3;

const IGNORED: GeolocationOutcome = { status: 'ignored' };

export function roundCoordinate(degrees: number): number {
  return Number(degrees.toFixed(POSITION_DECIMALS));
}

function positionFailure(code: number): GeolocationFailure {
  switch (code) {
    case PERMISSION_DENIED:
      return 'denied';
    case TIMEOUT:
      return 'timeout';
    default:
      return 'unavailable';
  }
}

/**
 * Turns the device position into a named, country-qualified location on explicit request. It
 * only reads the position (the caller selects the result through the regular selection flow),
 * runs one request at a time and never falls back to another location.
 *
 * A request ends when the browser answers, never while its permission prompt waits for the user.
 * Selecting another location meanwhile abandons it: the position watch is cleared and the reverse
 * lookup cancelled, so a late answer cannot replace the newer choice.
 */
@Injectable({ providedIn: 'root' })
export class CurrentLocation {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly api = inject(GeocodingApi);
  private readonly selected = inject(SelectedLocation);
  private readonly locale = inject(LanguageService);
  private readonly busy = signal(false);
  readonly pending = this.busy.asReadonly();

  locate(): Promise<GeolocationOutcome> {
    if (this.busy()) {
      return Promise.resolve(IGNORED);
    }

    this.busy.set(true);

    const located = this.position().pipe(
      switchMap((coords) => this.name(coords)),
      map((location): GeolocationOutcome => ({ status: 'located', location })),
      catchError((error: unknown) =>
        this.failureReason(error).pipe(
          map((reason): GeolocationOutcome => ({ status: 'failed', reason })),
        ),
      ),
    );
    const superseded = this.selected.changes.pipe(map(() => IGNORED));

    return firstValueFrom(race(located, superseded)).finally(() => this.busy.set(false));
  }

  /**
   * A single reading through `watchPosition`, because unlike `getCurrentPosition` it can be
   * cancelled: unsubscribing clears the watch, and the first answer ends it.
   */
  private position(): Observable<GeolocationCoordinates> {
    return new Observable((subscriber) => {
      const window = this.window;

      // Browsers expose geolocation only to secure contexts (HTTPS or localhost).
      if (window?.isSecureContext === false) {
        subscriber.error(new PositionError('insecure'));

        return;
      }

      const geolocation = window?.navigator.geolocation;

      if (!geolocation) {
        subscriber.error(new PositionError('unsupported'));

        return;
      }

      const watch = geolocation.watchPosition(
        (position) => {
          subscriber.next(position.coords);
          subscriber.complete();
        },
        (error) => subscriber.error(new PositionError(positionFailure(error.code))),
        POSITION_OPTIONS,
      );

      return () => geolocation.clearWatch(watch);
    });
  }

  private name(coords: GeolocationCoordinates): Observable<SavedLocation> {
    const latitude = roundCoordinate(coords.latitude);
    const longitude = roundCoordinate(coords.longitude);

    const language = this.locale.language();

    return this.api.reverse(latitude, longitude, language).pipe(
      switchMap(({ location }) => {
        const saved =
          location && toSavedLocation({ ...location, latitude, longitude }, language, 'position');

        return saved ? of(saved) : throwError(() => new PositionError('not-found'));
      }),
    );
  }

  private failureReason(error: unknown): Observable<GeolocationFailure> {
    if (!(error instanceof PositionError)) {
      return of(error instanceof ApiFailure && error.kind === 'offline' ? 'offline' : 'failed');
    }

    return error.reason === 'denied' ? this.denialReason() : of(error.reason);
  }

  /**
   * A closed prompt and a blocked permission report the same error code; only the permission state
   * tells them apart. A prompt that is still askable makes retrying meaningful.
   */
  private denialReason(): Observable<GeolocationFailure> {
    const permissions = this.window?.navigator.permissions;

    if (!permissions) {
      return of('denied');
    }

    return defer(() => from(permissions.query({ name: 'geolocation' }))).pipe(
      map((status): GeolocationFailure => (status.state === 'prompt' ? 'dismissed' : 'denied')),
      catchError(() => of<GeolocationFailure>('denied')),
    );
  }
}
