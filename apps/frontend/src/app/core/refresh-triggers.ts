import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { EMPTY, filter, fromEvent, map, merge, Observable, of, timer } from 'rxjs';

import { Connectivity } from './connectivity';

export interface RefreshSchedule {
  readonly cadenceMs: number;
  /** Completion time of the last successful load, in epoch milliseconds; 0 before any. */
  readonly loadedAt: () => number;
  readonly immediate?: boolean;
  readonly retries: Observable<unknown>;
}

export function isStale(loadedAt: number, cadenceMs: number): boolean {
  return Date.now() - loadedAt >= cadenceMs;
}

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
