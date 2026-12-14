import {
  DestroyRef,
  EnvironmentProviders,
  effect,
  inject,
  Injectable,
  Injector,
  provideAppInitializer,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  concatMap,
  EMPTY,
  finalize,
  first,
  from,
  ignoreElements,
  map,
  mergeMap,
  Observable,
  Subject,
  switchMap,
  tap,
  throwError,
  toArray,
} from 'rxjs';

import type { GeocodingLocation } from '@weather-news/contracts';

import { FavoritesStore } from '../favorites/favorites-store';
import { Language, LanguageService } from '../language.service';
import { GeocodingApi, normalizeGeocodingQuery } from './geocoding-api';
import {
  LocalizedLocationDetails,
  localizedDetails,
  LocationTranslations,
  missingLanguages,
  SavedLocation,
  toSavedLocation,
  withTranslations,
} from './location';
import { SelectedLocation } from './selected-location';

/** Resolution chains running at once; each makes at most three Geocoding requests in sequence. */
export const ENRICHMENT_CONCURRENCY = 2;
export const ENRICHMENT_MEMORY_LIMIT = 50;

interface Enrichment {
  readonly translations: LocationTranslations;
  readonly placeId?: number;
}

class UnresolvedLocationError extends Error {
  constructor() {
    super('Location names could not be resolved');
    this.name = 'UnresolvedLocationError';
  }
}

// Places resolve by Geocoding ID, places saved before IDs by exact-identity search, and
// position-named places by reverse lookup only after an explicit locate. A failure is not retried
// before the next start, so there is no request loop.
@Injectable({ providedIn: 'root' })
export class LocationEnrichment {
  private readonly api = inject(GeocodingApi);
  private readonly selected = inject(SelectedLocation);
  private readonly favorites = inject(FavoritesStore);
  private readonly language = inject(LanguageService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly queue = new Subject<SavedLocation>();
  private readonly resolved = new Map<string, Enrichment>();
  private readonly pending = new Set<string>();
  private readonly failed = new Set<string>();

  start(): void {
    this.queue
      .pipe(
        mergeMap((location) => this.run(location), ENRICHMENT_CONCURRENCY),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    effect(
      () => {
        const locations = [
          this.selected.location(),
          ...this.favorites.entries().map((entry) => entry.location),
        ];

        untracked(() => {
          for (const location of locations) {
            if (location) {
              this.request(location, false);
            }
          }
        });
      },
      { injector: this.injector },
    );
  }

  requestPosition(location: SavedLocation): void {
    this.request(location, true);
  }

  private request(location: SavedLocation, explicit: boolean): void {
    const { id } = location;
    const known = this.resolved.get(id);
    const current = known
      ? withTranslations(location, known.translations, known.placeId)
      : location;

    if (known) {
      this.apply(id, known);
    }

    if (
      missingLanguages(current).length === 0 ||
      this.pending.has(id) ||
      this.failed.has(id) ||
      (current.origin && !explicit)
    ) {
      return;
    }

    this.pending.add(id);
    this.queue.next(current);
  }

  private run(location: SavedLocation): Observable<never> {
    const { id } = location;

    return this.resolve(location, missingLanguages(location)).pipe(
      tap((enrichment) => {
        this.remember(id, enrichment);
        this.apply(id, enrichment);
      }),
      catchError(() => {
        this.failed.add(id);

        return EMPTY;
      }),
      finalize(() => this.pending.delete(id)),
      ignoreElements(),
    );
  }

  private resolve(location: SavedLocation, languages: readonly Language[]): Observable<Enrichment> {
    if (location.placeId !== undefined) {
      return this.byId(location, location.placeId, languages);
    }

    return location.origin === 'position'
      ? this.byPosition(location, languages)
      : this.bySearch(location, languages);
  }

  private byId(
    location: SavedLocation,
    placeId: number,
    languages: readonly Language[],
  ): Observable<Enrichment> {
    return this.perLanguage(languages, (language) =>
      this.api
        .lookup(placeId, language)
        .pipe(
          map(({ location: match }) => namesFor(location, match?.id === placeId ? match : null)),
        ),
    ).pipe(map((translations) => ({ placeId, translations })));
  }

  private byPosition(
    location: SavedLocation,
    languages: readonly Language[],
  ): Observable<Enrichment> {
    return this.perLanguage(languages, (language) =>
      this.api
        .reverse(location.latitude, location.longitude, language)
        .pipe(map(({ location: match }) => namesFor(location, match))),
    ).pipe(map((translations) => ({ translations })));
  }

  // Search matches localized names only in their own language, so the saved name is searched in
  // each language until a result has exactly the saved identity.
  private bySearch(
    location: SavedLocation,
    languages: readonly Language[],
  ): Observable<Enrichment> {
    const query = normalizeGeocodingQuery(location.name);

    if (!query) {
      return throwError(() => new UnresolvedLocationError());
    }

    const active = this.language.language();
    const order = [...languages].sort((a, b) => Number(b === active) - Number(a === active));

    return from(order).pipe(
      concatMap((language) =>
        this.api.search(query, language).pipe(
          map(({ locations }) => ({
            language,
            match: locations.find((match) => toSavedLocation(match, language)?.id === location.id),
          })),
        ),
      ),
      first(({ match }) => match?.id !== undefined),
      switchMap(({ language, match }) => {
        const placeId = match?.id;

        if (placeId === undefined) {
          return throwError(() => new UnresolvedLocationError());
        }

        const found = { [language]: namesFor(location, match ?? null) };
        const rest = languages.filter((candidate) => candidate !== language);

        return this.byId(location, placeId, rest).pipe(
          map(({ translations }) => ({ placeId, translations: { ...found, ...translations } })),
        );
      }),
    );
  }

  private perLanguage(
    languages: readonly Language[],
    names: (language: Language) => Observable<LocalizedLocationDetails>,
  ): Observable<LocationTranslations> {
    return from(languages).pipe(
      concatMap((language) => names(language).pipe(map((details) => [language, details] as const))),
      toArray(),
      map((entries) => Object.fromEntries(entries)),
    );
  }

  private remember(id: string, { translations, placeId }: Enrichment): void {
    const earlier = this.resolved.get(id);

    this.resolved.delete(id);
    this.resolved.set(id, {
      translations: { ...earlier?.translations, ...translations },
      ...((placeId ?? earlier?.placeId) === undefined
        ? {}
        : { placeId: placeId ?? earlier?.placeId }),
    });

    const oldest = this.resolved.keys().next().value;

    if (this.resolved.size > ENRICHMENT_MEMORY_LIMIT && oldest !== undefined) {
      this.resolved.delete(oldest);
    }
  }

  // A store is written only when it gains something, so the store watch cannot loop.
  private apply(id: string, enrichment: Enrichment): void {
    const selected = this.selected.location();

    if (selected?.id === id && adds(selected, enrichment)) {
      this.selected.refine(withTranslations(selected, enrichment.translations, enrichment.placeId));
    }

    for (const { location } of this.favorites.entries()) {
      if (location.id === id && adds(location, enrichment)) {
        this.favorites.refine(
          withTranslations(location, enrichment.translations, enrichment.placeId),
        );
      }
    }
  }
}

function adds(location: SavedLocation, { translations, placeId }: Enrichment): boolean {
  return (
    (placeId !== undefined && location.placeId === undefined) ||
    missingLanguages(location).some((language) => translations[language] !== undefined)
  );
}

// An answer naming a place in another country is not trusted as a translation.
function namesFor(
  location: SavedLocation,
  match: GeocodingLocation | null,
): LocalizedLocationDetails {
  const details = match && localizedDetails(match);

  if (!details || match.countryCode?.toUpperCase() !== location.countryCode) {
    throw new UnresolvedLocationError();
  }

  return details;
}

export function provideLocationEnrichment(): EnvironmentProviders {
  return provideAppInitializer(() => inject(LocationEnrichment).start());
}
