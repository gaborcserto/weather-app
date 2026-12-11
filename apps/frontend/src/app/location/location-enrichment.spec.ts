import { HttpRequest } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { GeocodingLocation } from '@weather-news/contracts';

import { provideGateway } from '../core/http/gateway';
import { FavoritesStore } from '../favorites/favorites-store';
import { LanguageService } from '../language.service';
import { localizedLocation, SavedLocation, toSavedLocation } from './location';
import { LocationEnrichment } from './location-enrichment';
import { SelectedLocation } from './selected-location';

const freshness = {
  retrievedAt: '2026-12-11T10:00:00.000Z',
  staleAt: '2026-12-12T10:00:00.000Z',
  isStale: false,
};
const viennaHu: GeocodingLocation = {
  id: 2761369,
  name: 'Bécs',
  latitude: 48.20849,
  longitude: 16.37208,
  country: 'Ausztria',
  countryCode: 'AT',
  administrativeAreas: ['Wien'],
  timezone: 'Europe/Vienna',
};
const viennaEn: GeocodingLocation = {
  ...viennaHu,
  name: 'Vienna',
  country: 'Austria',
  administrativeAreas: ['State of Vienna'],
};
const tokyoEn: GeocodingLocation = {
  id: 1850147,
  name: 'Tokyo',
  latitude: 35.6895,
  longitude: 139.69171,
  country: 'Japan',
  countryCode: 'JP',
  administrativeAreas: ['Tokyo'],
  timezone: 'Asia/Tokyo',
};
const tokyoHu: GeocodingLocation = { ...tokyoEn, name: 'Tokió', country: 'Japán' };

function saved(match: GeocodingLocation, language: 'hu' | 'en'): SavedLocation {
  const location = toSavedLocation(match, language);

  if (!location) {
    throw new Error('Expected a saved location');
  }

  return location;
}

/** A location as builds before translations stored it: base names only, no place ID. */
function legacy(match: GeocodingLocation): SavedLocation {
  const { translations: _translations, placeId: _placeId, ...rest } = saved(match, 'en');

  return rest;
}

const isGeocoding = (request: HttpRequest<unknown>) => request.url.includes('/v1/geocoding/');
const isWeather = (request: HttpRequest<unknown>) => request.url.includes('/v1/weather');
const lookupOf = (id: number, language: string) => (request: HttpRequest<unknown>) =>
  request.url.endsWith(`/v1/geocoding/locations/${id}`) &&
  request.params.get('language') === language;

function setup(language: 'hu' | 'en' = 'hu') {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });
  TestBed.inject(LanguageService).setLanguage(language);

  const enrichment = TestBed.inject(LocationEnrichment);

  enrichment.start();

  return {
    enrichment,
    http: TestBed.inject(HttpTestingController),
    selected: TestBed.inject(SelectedLocation),
    favorites: TestBed.inject(FavoritesStore),
    language: TestBed.inject(LanguageService),
  };
}

describe('LocationEnrichment', () => {
  it('resolves only the missing language of a selected search result through its ID', () => {
    const { http, selected } = setup('hu');
    const vienna = saved(viennaHu, 'hu');

    selected.select(vienna);
    TestBed.tick();

    const lookup = http.expectOne(lookupOf(2761369, 'en'));
    http.expectNone(lookupOf(2761369, 'hu'));
    lookup.flush({ location: viennaEn, freshness });

    const enriched = selected.location();

    expect(enriched?.id).toBe(vienna.id);
    expect(enriched?.name).toBe('Bécs');
    expect(enriched?.translations?.en?.name).toBe('Vienna');
    expect(enriched?.translations?.hu?.name).toBe('Bécs');
    http.verify();
  });

  it('switches names instantly without geocoding or weather requests once both languages are known', () => {
    const { http, selected, favorites, language } = setup('hu');

    selected.select(saved(viennaHu, 'hu'));
    TestBed.tick();
    http.expectOne(lookupOf(2761369, 'en')).flush({ location: viennaEn, freshness });

    const location = selected.location();

    if (!location) {
      throw new Error('Missing selection');
    }

    favorites.add(location);
    language.setLanguage('en');
    TestBed.tick();
    language.setLanguage('hu');
    language.setLanguage('en');
    TestBed.tick();

    expect(localizedLocation(location, language.language()).name).toBe('Vienna');
    expect(localizedLocation(favorites.entries()[0]?.location ?? location, 'hu').name).toBe('Bécs');
    http.expectNone(isGeocoding);
    http.expectNone(isWeather);
    http.verify();
  });

  it('shares one request between the selected location and a favorite of the same place', () => {
    const { http, selected, favorites } = setup('hu');
    const vienna = saved(viennaHu, 'hu');

    favorites.add(vienna);
    selected.select(vienna);
    TestBed.tick();

    http.expectOne(lookupOf(2761369, 'en')).flush({ location: viennaEn, freshness });

    expect(selected.location()?.translations?.en?.name).toBe('Vienna');
    expect(favorites.entries()[0]?.location.translations?.en?.name).toBe('Vienna');
    http.verify();
  });

  it('reuses names resolved earlier when the same place is selected again', () => {
    const { http, selected } = setup('hu');

    selected.select(saved(viennaHu, 'hu'));
    TestBed.tick();
    http.expectOne(lookupOf(2761369, 'en')).flush({ location: viennaEn, freshness });

    selected.select(saved(tokyoHu, 'hu'));
    TestBed.tick();
    http.expectOne(lookupOf(1850147, 'en')).flush({ location: tokyoEn, freshness });

    selected.select(saved(viennaHu, 'hu'));
    TestBed.tick();

    http.expectNone(isGeocoding);
    expect(selected.location()?.translations?.en?.name).toBe('Vienna');
  });

  it('makes no requests for restored locations that are already complete', () => {
    const { http, selected, favorites, enrichment } = setup('en');
    const complete = {
      ...saved(viennaHu, 'hu'),
      translations: {
        hu: { name: 'Bécs', country: 'Ausztria', administrativeAreas: ['Wien'] },
        en: { name: 'Vienna', country: 'Austria', administrativeAreas: [] },
      },
    };

    favorites.restore([{ location: complete }]);
    selected.select(complete);
    TestBed.tick();

    http.expectNone(isGeocoding);
    expect(enrichment).toBeDefined();
  });

  it('keeps the location and does not retry after a failed lookup', () => {
    const { http, selected, favorites } = setup('hu');
    const vienna = saved(viennaHu, 'hu');

    selected.select(vienna);
    TestBed.tick();
    http
      .expectOne(lookupOf(2761369, 'en'))
      .flush({ code: 'PROVIDER_UNAVAILABLE' }, { status: 503, statusText: 'Unavailable' });

    favorites.add(vienna);
    selected.select({ ...vienna });
    TestBed.tick();

    expect(selected.location()?.id).toBe(vienna.id);
    expect(localizedLocation(vienna, 'en').name).toBe('Bécs');
    http.expectNone(isGeocoding);
  });

  it('does not trust an answer for another place', () => {
    const { http, selected } = setup('hu');

    selected.select(saved(viennaHu, 'hu'));
    TestBed.tick();
    http
      .expectOne(lookupOf(2761369, 'en'))
      .flush({ location: { ...viennaEn, countryCode: 'DE' }, freshness });

    expect(selected.location()?.translations?.en).toBeUndefined();
    http.verify();
  });

  it('applies late answers only to the place they belong to', () => {
    const { http, selected } = setup('hu');

    selected.select(saved(viennaHu, 'hu'));
    TestBed.tick();
    const late = http.expectOne(lookupOf(2761369, 'en'));

    const tokyo = saved(tokyoHu, 'hu');
    selected.select(tokyo);
    TestBed.tick();
    late.flush({ location: viennaEn, freshness });

    expect(selected.location()?.id).toBe(tokyo.id);
    expect(selected.location()?.translations?.en).toBeUndefined();
    http.expectOne(lookupOf(1850147, 'en')).flush({ location: tokyoEn, freshness });
    expect(selected.location()?.translations?.en?.name).toBe('Tokyo');
  });

  it('bounds concurrent resolution chains', () => {
    const { http, favorites } = setup('hu');

    favorites.restore([
      { location: saved(viennaHu, 'hu') },
      { location: saved(tokyoHu, 'hu') },
      { location: saved({ ...tokyoHu, id: 7, latitude: 1, name: 'Más' }, 'hu') },
    ]);
    TestBed.tick();

    const first = http.match(isGeocoding);

    expect(first).toHaveLength(2);
    first[0]?.flush({ location: viennaEn, freshness });

    expect(http.match(isGeocoding)).toHaveLength(1);
  });

  it('matches a legacy location by search on its exact identity, then looks up the other language', () => {
    const { http, favorites } = setup('hu');
    const vienna = legacy(viennaEn);

    favorites.restore([{ location: vienna }]);
    TestBed.tick();

    const search = http.expectOne((request) => request.url.endsWith('/v1/geocoding/search'));

    expect(search.request.params.get('query')).toBe('Vienna');
    expect(search.request.params.get('language')).toBe('hu');
    search.flush({
      locations: [{ ...viennaHu, id: 1, latitude: 10 }, viennaHu],
      freshness,
    });
    http.expectOne(lookupOf(2761369, 'en')).flush({ location: viennaEn, freshness });

    const enriched = favorites.entries()[0]?.location;

    expect(enriched?.placeId).toBe(2761369);
    expect(enriched?.translations?.hu?.name).toBe('Bécs');
    expect(enriched?.translations?.en?.name).toBe('Vienna');
    expect(enriched?.name).toBe('Vienna');
  });

  it('tries the other language for a legacy name and gives up without a reliable match', () => {
    const { http, favorites } = setup('hu');

    favorites.restore([{ location: legacy(viennaEn) }]);
    TestBed.tick();

    http
      .expectOne((request) => request.params.get('language') === 'hu')
      .flush({ locations: [], freshness });
    http
      .expectOne((request) => request.params.get('language') === 'en')
      .flush({ locations: [{ ...viennaEn, latitude: 48.3 }], freshness });

    expect(favorites.entries()[0]?.location.translations).toBeUndefined();
    http.expectNone(isGeocoding);
  });

  it('resolves a position-named place by reverse lookup only after an explicit locate', () => {
    const { http, selected, enrichment } = setup('hu');
    const reverse = { ...viennaHu, id: undefined, latitude: 48.2, longitude: 16.37 };
    const place = toSavedLocation(reverse, 'hu', 'position');

    if (!place) {
      throw new Error('Expected a position location');
    }

    selected.select(place);
    TestBed.tick();
    http.expectNone(isGeocoding);

    enrichment.requestPosition(place);
    const request = http.expectOne((candidate) => candidate.url.endsWith('/v1/geocoding/reverse'));

    expect(request.request.params.get('language')).toBe('en');
    expect(request.request.params.get('latitude')).toBe('48.2');
    request.flush({ location: { ...viennaEn, id: undefined }, freshness });

    expect(selected.location()?.translations?.en?.name).toBe('Vienna');
    expect(selected.location()?.origin).toBe('position');
  });
});
