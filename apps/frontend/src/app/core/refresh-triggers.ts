import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { EMPTY, filter, fromEvent, map, merge, Observable, of, timer } from 'rxjs';

import { Connectivity } from './connectivity';

export interface RefreshSchedule {
  /** Interval between refreshes while the page is visible. */
  readonly cadenceMs: number;
  /** Completion time of the last successful load, in epoch milliseconds; 0 before any. */
  readonly loadedAt: () => number;
  /** Whether to load at subscription; false when the data in hand is still current. */
  readonly immediate?: boolean;
  /** Explicit user retries. */
  readonly retries: Observable<unknown>;
}

/** True when data loaded at `loadedAt` is at least one refresh cadence old. */
export function isStale(loadedAt: number, cadenceMs: number): boolean {
  return Date.now() - loadedAt >= cadenceMs;
}

/**
 * The shared refresh policy of remote data owners: load at once, then on the cadence while the
 * page is visible, on return to the page when the data is stale, on retry and on reconnection.
 */
@Injectable({ providedIn: 'root' })
export class RefreshTriggers {
  private readonly document = inject(DOCUMENT);
  private readonly connectivity = inject(Connectivity);

  watch(schedule: RefreshSchedule): Observable<void> {
    const { cadenceMs, loadedAt, immediate = true, retries } = schedule;
    const visible = (): boolean => this.document.visibilityState !== 'hidden';

    return merge(
      immediate ? of(null) : EMPTY,
      timer(cadenceMs, cadenceMs).pipe(filter(visible)),
      fromEvent(this.document, 'visibilitychange').pipe(
        filter(() => visible() && isStale(loadedAt(), cadenceMs)),
      ),
      retries,
      this.connectivity.reconnects,
    ).pipe(map(() => undefined));
  }
}
