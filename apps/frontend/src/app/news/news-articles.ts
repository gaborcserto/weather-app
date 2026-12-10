import { computed, inject, Injectable } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  catchError,
  exhaustMap,
  map,
  Observable,
  of,
  scan,
  startWith,
  Subject,
  switchMap,
  tap,
} from 'rxjs';

import type { NewsArticle, NewsResponse, NewsSourceOutcome } from '@weather-news/contracts';

import { RefreshTriggers } from '../core/refresh-triggers';
import { NewsApi } from './news-api';
import { NewsSources } from './news-sources';

/** Headlines change more slowly than weather; the Gateway caches feeds for longer still. */
export const NEWS_REFRESH_MS = 15 * 60 * 1000;

export interface NewsArticlesState {
  /** idle: nothing followed; error: the last request failed (earlier headlines are kept). */
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly refreshing: boolean;
  readonly articles: readonly NewsArticle[];
  readonly outcomes: readonly NewsSourceOutcome[];
}

const IDLE: NewsArticlesState = { status: 'idle', refreshing: false, articles: [], outcomes: [] };

type LoadEvent =
  | { readonly kind: 'start' }
  | { readonly kind: 'success'; readonly response: NewsResponse }
  | { readonly kind: 'failure' };

export function reduceNews(state: NewsArticlesState, event: LoadEvent): NewsArticlesState {
  const hasData = state.status === 'ready' || state.articles.length > 0;

  switch (event.kind) {
    case 'start':
      return hasData ? { ...state, refreshing: true } : { ...IDLE, status: 'loading' };
    case 'success':
      return {
        status: 'ready',
        refreshing: false,
        articles: event.response.articles,
        outcomes: event.response.sources,
      };
    case 'failure':
      return { ...state, status: 'error', refreshing: false };
  }
}

/**
 * Owns headlines for the followed sources. Changing the presentation filter never requests;
 * changing the followed set replaces earlier requests. Refreshes run while the page is visible.
 */
@Injectable({ providedIn: 'root' })
export class NewsArticles {
  private readonly api = inject(NewsApi);
  private readonly sources = inject(NewsSources);
  private readonly refresh = inject(RefreshTriggers);
  private readonly retries = new Subject<void>();
  private loadedAt = 0;

  /** The followed set in a fixed order, so a different selection order alone never requests. */
  private readonly sourceIds = computed(
    () =>
      this.sources
        .enabledSources()
        .map((source) => source.id)
        .sort((a, b) => a.localeCompare(b)),
    { equal: (a, b) => a.join() === b.join() },
  );

  readonly current = toSignal(this.states(), { initialValue: IDLE });

  retry(): void {
    this.retries.next();
  }

  private states(): Observable<NewsArticlesState> {
    // Earlier headlines stay visible while a changed source selection loads.
    let latest = IDLE;

    return toObservable(this.sourceIds).pipe(
      switchMap((ids) =>
        ids.length
          ? this.refresh
              .watch({
                cadenceMs: NEWS_REFRESH_MS,
                loadedAt: () => this.loadedAt,
                retries: this.retries,
              })
              .pipe(
                exhaustMap(() => this.load(ids)),
                scan(reduceNews, latest),
              )
          : of(IDLE),
      ),
      tap((state) => {
        latest = state;
      }),
    );
  }

  private load(ids: readonly string[]): Observable<LoadEvent> {
    return this.api.articles(ids).pipe(
      tap(() => {
        this.loadedAt = Date.now();
      }),
      map((response): LoadEvent => ({ kind: 'success', response })),
      catchError(() => of<LoadEvent>({ kind: 'failure' })),
      startWith<LoadEvent>({ kind: 'start' }),
    );
  }
}
