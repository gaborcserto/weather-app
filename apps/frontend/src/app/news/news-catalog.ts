import { computed, inject, Injectable, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  catchError,
  exhaustMap,
  filter,
  map,
  merge,
  of,
  startWith,
  Subject,
  switchMap,
  take,
} from 'rxjs';

import { NewsApi } from './news-api';
import { NewsSources } from './news-sources';

export type NewsCatalogStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Loads the backend source registry into NewsSources, once, when news is in use: a source is
 * followed, or a source list is shown. Without either, no news request is made. A failed load
 * keeps any earlier catalog and can be retried.
 */
@Injectable({ providedIn: 'root' })
export class NewsCatalog {
  private readonly api = inject(NewsApi);
  private readonly sources = inject(NewsSources);
  private readonly retries = new Subject<void>();
  private readonly shown = signal(false);
  private readonly demand = computed(() => this.shown() || this.sources.enabledIds().length > 0);

  readonly status = toSignal(
    toObservable(this.demand).pipe(
      filter(Boolean),
      take(1),
      switchMap(() =>
        merge(of(null), this.retries).pipe(
          exhaustMap(() =>
            this.api.sources().pipe(
              map((catalog): NewsCatalogStatus => {
                this.sources.setCatalog(catalog.sources);

                return 'ready';
              }),
              catchError(() => of<NewsCatalogStatus>('error')),
              startWith<NewsCatalogStatus>('loading'),
            ),
          ),
        ),
      ),
    ),
    { initialValue: 'idle' as NewsCatalogStatus },
  );

  /** Called by views that list sources, so the catalog loads even before any are followed. */
  require(): void {
    this.shown.set(true);
  }

  retry(): void {
    this.retries.next();
  }
}
