import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NominatimReverseClient, normalizePlace, settlementExtent } from './nominatim.client';

const request = { latitude: 47.68, longitude: 17.63, language: 'en' } as const;

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}

const gyor = {
  place_id: 67254061,
  osm_type: 'relation',
  name: 'Gyor',
  address: {
    city: 'Gyor',
    municipality: 'Győri járás',
    county: 'Győr-Moson-Sopron',
    state: 'Transdanubia',
    country: 'Hungary',
    country_code: 'hu',
  },
  boundingbox: ['47.59', '47.74', '17.50', '17.80'],
};

describe('normalizePlace', () => {
  it('names the settlement, keeps the requested coordinates and drops provider identifiers', () => {
    expect(normalizePlace(gyor, request)).toEqual({
      name: 'Gyor',
      latitude: 47.68,
      longitude: 17.63,
      country: 'Hungary',
      countryCode: 'HU',
      administrativeAreas: ['Győr-Moson-Sopron', 'Transdanubia'],
      timezone: null,
      extent: { south: 47.59, west: 17.5, north: 47.74, east: 17.8 },
    });
  });

  it('omits the extent when the bounding box is missing', () => {
    expect(normalizePlace({ address: gyor.address }, request)).not.toHaveProperty('extent');
  });

  it('prefers a town or village when the position has no city', () => {
    const address = {
      village: 'Tihany',
      state: 'Veszprém',
      country: 'Hungary',
      country_code: 'hu',
    };

    expect(normalizePlace({ address }, request)).toMatchObject({
      name: 'Tihany',
      administrativeAreas: ['Veszprém'],
    });
  });

  it('reports no named place for an error body, such as a position at sea', () => {
    expect(normalizePlace({ error: 'Unable to geocode' }, request)).toBeNull();
  });

  it.each([
    ['no settlement', { county: 'Somewhere', country: 'Hungary', country_code: 'hu' }],
    ['no country', { city: 'Gyor', country_code: 'hu' }],
    ['malformed country code', { city: 'Gyor', country: 'Hungary', country_code: 'hun' }],
    ['overlong name', { city: 'x'.repeat(101), country: 'Hungary', country_code: 'hu' }],
  ])('reports no named place with %s', (_label, address) => {
    expect(normalizePlace({ address }, request)).toBeNull();
  });

  it.each([[null], [[]], ['text'], [{ address: 'Gyor' }], [{}]])(
    'rejects a malformed response %j',
    (payload) => {
      expect(() => normalizePlace(payload, request)).toThrow('INVALID_RESPONSE');
    },
  );
});

describe('settlementExtent', () => {
  it('maps the south, north, west, east box and keeps one crossing the antimeridian', () => {
    expect(settlementExtent(['-17.9', '-17.6', '179.5', '-179.8'])).toEqual({
      south: -17.9,
      west: 179.5,
      north: -17.6,
      east: -179.8,
    });
  });

  it.each([
    ['not a list', '47.5,47.7,17.5,17.8'],
    ['too few values', ['47.5', '47.7', '17.5']],
    ['non-numeric', ['47.5', 'north', '17.5', '17.8']],
    ['empty value', ['', '47.7', '17.5', '17.8']],
    ['out of range', ['47.5', '91', '17.5', '17.8']],
    ['south above north', ['47.7', '47.5', '17.5', '17.8']],
    ['implausibly large', ['40', '50', '10', '20']],
  ])('rejects a box that is %s', (_case, box) => {
    expect(settlementExtent(box)).toBeUndefined();
  });
});

describe('NominatimReverseClient', () => {
  beforeEach(() => {
    vi.stubEnv('REVERSE_GEOCODING_CONTACT', 'test@example.com');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('requests a settlement-level lookup in the preferred language with an identifying agent', async () => {
    const fetch = vi.spyOn(global, 'fetch').mockResolvedValue(jsonResponse(gyor));

    await expect(new NominatimReverseClient().reverse(request)).resolves.toMatchObject({
      name: 'Gyor',
    });

    const [url, init] = fetch.mock.calls[0] ?? [];

    expect(String(url)).toBe(
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=47.68&lon=17.63&zoom=10&addressdetails=1&accept-language=en',
    );
    expect(init).toMatchObject({
      redirect: 'manual',
      headers: { 'User-Agent': 'weather-news-dashboard/0.1 (+test@example.com)' },
    });
  });
});
