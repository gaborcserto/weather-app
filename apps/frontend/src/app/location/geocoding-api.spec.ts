import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { provideGateway } from '../core/http/gateway';
import { GeocodingApi, normalizeGeocodingQuery } from './geocoding-api';

const freshness = {
  retrievedAt: '2026-12-09T10:00:00.000Z',
  staleAt: '2026-12-10T10:00:00.000Z',
  isStale: false,
};

function setup(): { http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });

  return { http: TestBed.inject(HttpTestingController) };
}

describe('normalizeGeocodingQuery', () => {
  it('trims, applies NFC and replaces controls', () => {
    const decomposed = `  Gyo${String.fromCodePoint(0x30b)}r\n`;

    expect(normalizeGeocodingQuery(decomposed)).toBe('Győr');
    expect(normalizeGeocodingQuery('New\tYork')).toBe('New York');
  });

  it('counts Unicode code points against the 3 to 100 bounds', () => {
    expect(normalizeGeocodingQuery('ab')).toBeNull();
    expect(normalizeGeocodingQuery('Pécs')).toBe('Pécs');
    expect(normalizeGeocodingQuery('😀😀😀')).toBe('😀😀😀');
    expect(normalizeGeocodingQuery('a'.repeat(101))).toBeNull();
    expect(normalizeGeocodingQuery('ab\uD800c')).toBeNull();
  });
});

describe('GeocodingApi', () => {
  it('searches with language and limit and keeps nullable country fields', async () => {
    const { http } = setup();
    const result = firstValueFrom(TestBed.inject(GeocodingApi).search('Paris', 'hu', 5));
    const request = http.expectOne((candidate) => candidate.url === '/api/v1/geocoding/search');

    expect(request.request.params.get('language')).toBe('hu');
    expect(request.request.params.get('limit')).toBe('5');
    request.flush({
      locations: [
        {
          latitude: 0,
          longitude: 0,
          name: 'Null Island',
          country: null,
          countryCode: null,
          administrativeAreas: [],
          timezone: null,
        },
      ],
      freshness,
    });

    await expect(result).resolves.toMatchObject({ locations: [{ country: null }] });
  });

  it('names a position through the reverse endpoint and accepts a null location', async () => {
    const { http } = setup();
    const api = TestBed.inject(GeocodingApi);
    const named = firstValueFrom(api.reverse(47.5, 19.04, 'hu'));
    const request = http.expectOne((candidate) => candidate.url === '/api/v1/geocoding/reverse');

    expect(request.request.params.get('latitude')).toBe('47.5');
    expect(request.request.params.get('longitude')).toBe('19.04');
    expect(request.request.params.get('language')).toBe('hu');
    request.flush({
      location: {
        latitude: 47.5,
        longitude: 19.04,
        name: 'Budapest',
        country: 'Magyarország',
        countryCode: 'HU',
        administrativeAreas: [],
        timezone: null,
        extent: { south: 47.35, west: 18.93, north: 47.61, east: 19.34 },
      },
      freshness,
    });

    await expect(named).resolves.toMatchObject({
      location: {
        name: 'Budapest',
        extent: { south: 47.35, west: 18.93, north: 47.61, east: 19.34 },
      },
    });

    const empty = firstValueFrom(api.reverse(40, -30, 'en'));
    http
      .expectOne((candidate) => candidate.url === '/api/v1/geocoding/reverse')
      .flush({
        location: null,
        freshness,
      });

    await expect(empty).resolves.toMatchObject({ location: null });
  });

  it('rejects a malformed reverse response', async () => {
    const { http } = setup();
    const result = firstValueFrom(TestBed.inject(GeocodingApi).reverse(47.5, 19.04, 'en'));

    http
      .expectOne((candidate) => candidate.url === '/api/v1/geocoding/reverse')
      .flush({ location: { name: 'Budapest' }, freshness });

    await expect(result).rejects.toBeDefined();
  });
});
