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
import { Spinner } from '../shared/spinner/spinner';
import { CurrentLocation, GeolocationFailure } from './current-location';
import { GeocodingApi, normalizeGeocodingQuery } from './geocoding-api';
import { GeolocationErrorDialog } from './geolocation-error-dialog';
import {
  LocalizedLocationDetails,
  locationDetail,
  localizedLocation,
  SavedLocation,
  toSavedLocation,
} from './location';
import { LocationEnrichment } from './location-enrichment';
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
function resultState(matches: readonly GeocodingLocation[], language: Language): SearchState {
  const unique = new Map<string, SavedLocation>();

  for (const match of matches) {
    const location = toSavedLocation(match, language);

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
  imports: [GeolocationErrorDialog, NgIcon, Spinner],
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
  private readonly enrichment = inject(LocationEnrichment);
  readonly locale = inject(LanguageService);
  readonly geolocation = inject(CurrentLocation);

  readonly query = signal('');
  readonly expanded = signal(false);
  readonly activeIndex = signal(-1);
  /** Why the last locate request failed; the error dialog is open while it is set. */
  readonly geolocationFailure = signal<GeolocationFailure | null>(null);
  /** Announces selections, which happen after the popup has closed. */
  private readonly confirmation = signal('');
  private readonly attempt = signal(0);

  readonly state = toSignal(this.searches(), { initialValue: IDLE });
  readonly locations = computed(() => {
    const state = this.state();

    return state.status === 'results' ? state.locations : [];
  });
  readonly popupOpen = computed(() => this.expanded() && this.state().status !== 'idle');
  readonly activeId = computed(() =>
    this.popupOpen() && this.activeIndex() >= 0 ? this.optionId(this.activeIndex()) : null,
  );
  readonly statusMessage = computed(() => {
    const text = this.locale.text();
    const state = this.state();

    if (this.geolocation.pending()) {
      return text.geolocating;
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

  /** A location's names in the active language. */
  names(location: SavedLocation): LocalizedLocationDetails {
    return localizedLocation(location, this.locale.language());
  }

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');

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
    this.geolocationFailure.set(null);
    this.query.set('');
    this.close();
    this.confirmation.set(
      this.locale.format('locationSelected', { name: this.names(location).name }),
    );

    if (this.router.url !== '/') {
      void this.router.navigateByUrl('/');
    }
  }

  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  /**
   * Selects the device's location through the same flow as a search result. Failures keep the
   * current location and open the error dialog, from which the user can retry or return to the
   * search. A click while a request runs is ignored; search stays usable meanwhile.
   */
  async useCurrentLocation(): Promise<void> {
    if (this.geolocation.pending()) {
      return;
    }

    this.geolocationFailure.set(null);
    this.close();

    const outcome = await this.geolocation.locate();

    if (outcome.status === 'located') {
      this.choose(outcome.location);
      this.enrichment.requestPosition(outcome.location);
    } else if (outcome.status === 'failed') {
      this.geolocationFailure.set(outcome.reason);
    }
  }

  /** Closes the error dialog and asks for the position again. */
  retryLocation(): void {
    this.geolocationFailure.set(null);
    void this.useCurrentLocation();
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
              map(({ locations }) => resultState(locations, language)),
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
