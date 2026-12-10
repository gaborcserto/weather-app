import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLocateFixed, lucideSearch } from '@ng-icons/lucide';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  map,
  Observable,
  of,
  startWith,
  switchMap,
  timer,
} from 'rxjs';

import type { GeocodingLocation } from '@weather-news/contracts';

import { ApiFailure } from '../core/http/api-failure';
import { Language, LanguageService } from '../language.service';
import { GeocodingApi, normalizeGeocodingQuery } from './geocoding-api';
import { locationDetail, SavedLocation, toSavedLocation } from './location';
import { SelectedLocation } from './selected-location';

/** Waits for a typing pause before searching; obsolete requests are cancelled by switchMap. */
export const SEARCH_DEBOUNCE_MS = 300;

export type SearchState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'results'; readonly locations: readonly SavedLocation[] }
  | { readonly status: 'empty' }
  | { readonly status: 'error'; readonly offline: boolean };

interface SearchRequest {
  readonly query: string | null;
  readonly language: Language;
  readonly attempt: number;
}

const IDLE: SearchState = { status: 'idle' };
const LOADING: SearchState = { status: 'loading' };

/** Usable matches in Geocoding order, without places lacking a country or duplicate identities. */
function resultState(matches: readonly GeocodingLocation[]): SearchState {
  const unique = new Map<string, SavedLocation>();

  for (const match of matches) {
    const location = toSavedLocation(match);

    if (location && !unique.has(location.id)) {
      unique.set(location.id, location);
    }
  }

  return unique.size > 0
    ? { status: 'results', locations: [...unique.values()] }
    : { status: 'empty' };
}

/** Wraps around the options; with none active, down starts at the first and up at the last. */
export function nextIndex(current: number, step: 1 | -1, count: number): number {
  if (current < 0) {
    return step > 0 ? 0 : count - 1;
  }

  return (current + step + count) % count;
}

/**
 * Scrolls only the list so an option is fully visible, keeping a small margin from the edge. It
 * never scrolls the page, unlike `scrollIntoView`. The list must be the option's offset parent.
 */
export function keepOptionInView(list: HTMLElement, option: HTMLElement, margin = 4): void {
  const top = option.offsetTop;
  const bottom = top + option.offsetHeight;

  if (top - margin < list.scrollTop) {
    list.scrollTop = Math.max(0, top - margin);
  } else if (bottom + margin > list.scrollTop + list.clientHeight) {
    list.scrollTop = bottom + margin - list.clientHeight;
  }
}

/** Header location search following the ARIA combobox pattern with a listbox popup. */
@Component({
  selector: 'app-location-search',
  imports: [NgIcon],
  providers: [provideIcons({ lucideLocateFixed, lucideSearch })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './location-search.html',
  styleUrl: './location-search.scss',
  host: { '(focusout)': 'onFocusOut($event)' },
})
export class LocationSearch {
  private readonly api = inject(GeocodingApi);
  private readonly selected = inject(SelectedLocation);
  private readonly router = inject(Router);
  readonly locale = inject(LanguageService);

  readonly query = signal('');
  readonly expanded = signal(false);
  readonly activeIndex = signal(-1);
  /** A transient explanation shown in the popup, such as the geolocation limitation. */
  readonly notice = signal<string | null>(null);
  /** Announces selections, which happen after the popup has closed. */
  private readonly confirmation = signal('');
  private readonly attempt = signal(0);

  readonly state = toSignal(this.searches(), { initialValue: IDLE });
  readonly locations = computed(() => {
    const state = this.state();

    return state.status === 'results' ? state.locations : [];
  });
  readonly popupOpen = computed(
    () => this.expanded() && (this.notice() !== null || this.state().status !== 'idle'),
  );
  readonly activeId = computed(() =>
    this.popupOpen() && this.activeIndex() >= 0 ? this.optionId(this.activeIndex()) : null,
  );
  readonly statusMessage = computed(() => {
    const text = this.locale.text();
    const state = this.state();
    const notice = this.notice();

    if (notice !== null) {
      return notice;
    }

    if (!this.popupOpen()) {
      return this.confirmation();
    }

    switch (state.status) {
      case 'loading':
        return text.searchLoading;
      case 'results':
        return this.locale.format('searchResults', { count: state.locations.length });
      case 'empty':
        return text.searchEmpty;
      case 'error':
        return state.offline ? text.searchOffline : text.searchError;
      default:
        return '';
    }
  });

  readonly detail = locationDetail;

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('input');

  constructor() {
    // Keyboard navigation moves aria-activedescendant, not focus, so the list follows it.
    afterRenderEffect(() => {
      const id = this.activeId();
      const list = this.list().nativeElement;
      const option = id === null ? null : list.querySelector<HTMLElement>(`#${id}`);

      if (option) {
        keepOptionInView(list, option);
      }
    });
  }

  optionId(index: number): string {
    return `location-option-${index}`;
  }

  onInput(value: string): void {
    this.query.set(value);
    this.notice.set(null);
    this.activeIndex.set(-1);
    this.expanded.set(true);
  }

  onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.moveActive(event.key === 'ArrowDown' ? 1 : -1);
        break;
      case 'Enter':
        this.chooseActive(event);
        break;
      case 'Escape':
        this.dismiss(event);
        break;
    }
  }

  choose(location: SavedLocation): void {
    this.selected.select(location);
    this.query.set('');
    this.close();
    this.confirmation.set(this.locale.format('locationSelected', { name: location.name }));

    if (this.router.url !== '/') {
      void this.router.navigateByUrl('/');
    }
  }

  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  /**
   * Reverse geocoding is unavailable (the geocoding provider has no reverse endpoint), so a device
   * position cannot be turned into the named, country-qualified location weather requires. The
   * position is therefore never requested and the current location is kept. The notice opens
   * under the search field, which takes focus so the user can type a city straight away.
   */
  explainGeolocation(): void {
    this.notice.set(this.locale.text().geolocationUnavailable);
    this.expanded.set(true);
    this.input().nativeElement.focus();
  }

  onFocusOut(event: FocusEvent): void {
    const host = event.currentTarget;
    const next = event.relatedTarget;

    if (!(host instanceof Node) || !(next instanceof Node) || !host.contains(next)) {
      this.close();
    }
  }

  private close(): void {
    this.expanded.set(false);
    this.activeIndex.set(-1);
    this.notice.set(null);
  }

  private moveActive(step: 1 | -1): void {
    const count = this.locations().length;

    this.expanded.set(true);

    if (count > 0) {
      this.activeIndex.set(nextIndex(this.activeIndex(), step, count));
    }
  }

  private chooseActive(event: KeyboardEvent): void {
    const location = this.locations()[this.activeIndex()];

    if (this.popupOpen() && location) {
      event.preventDefault();
      this.choose(location);
    }
  }

  /** Escape closes the popup first, then clears the query. */
  private dismiss(event: KeyboardEvent): void {
    if (this.popupOpen()) {
      event.preventDefault();
      this.close();
    } else if (this.query()) {
      event.preventDefault();
      this.query.set('');
    }
  }

  private searches(): Observable<SearchState> {
    return combineLatest({
      query: toObservable(this.query).pipe(map(normalizeGeocodingQuery)),
      language: toObservable(this.locale.language),
      attempt: toObservable(this.attempt),
    }).pipe(
      distinctUntilChanged(
        (previous: SearchRequest, next: SearchRequest) =>
          previous.query === next.query &&
          previous.language === next.language &&
          previous.attempt === next.attempt,
      ),
      switchMap(({ query, language }) =>
        query === null
          ? of(IDLE)
          : timer(SEARCH_DEBOUNCE_MS).pipe(
              switchMap(() => this.api.search(query, language)),
              map(({ locations }) => resultState(locations)),
              startWith(LOADING),
              catchError((error: unknown) =>
                of<SearchState>({
                  status: 'error',
                  offline: error instanceof ApiFailure && error.kind === 'offline',
                }),
              ),
            ),
      ),
    );
  }
}
