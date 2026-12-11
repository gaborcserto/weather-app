import { describe, expect, it } from 'vitest';

import { InvalidResponseError } from '../core/http/decode';
import { locationId } from './location';
import {
  comparablePlaceName,
  geographicExtent,
  LocalityIdentity,
  optionalExtent,
  sameLocality,
} from './location-identity';

function place(
  name: string,
  latitude: number,
  longitude: number,
  extra: Partial<LocalityIdentity> = {},
): LocalityIdentity {
  const countryCode = extra.countryCode ?? 'HU';

  return {
    id: locationId(countryCode, latitude, longitude),
    name,
    countryCode,
    latitude,
    longitude,
    ...extra,
  };
}

/** Győr as found by search (the settlement's centre) and by a rounded device position. */
const searchedGyor = place('Győr', 47.68333, 17.63512);
const locatedGyor = place('Gyor', 47.66, 17.7, {
  extent: { south: 47.59, west: 17.5, north: 47.74, east: 17.8 },
});

describe('comparablePlaceName', () => {
  it('ignores case, diacritics, punctuation and spacing', () => {
    expect(comparablePlaceName('Győr')).toBe(comparablePlaceName('GYOR'));
    expect(comparablePlaceName('Saint-Étienne')).toBe(comparablePlaceName('Saint  Etienne'));
    expect(comparablePlaceName('Szeged')).not.toBe(comparablePlaceName('Szegvár'));
  });
});

describe('sameLocality', () => {
  it('matches a search result inside the extent of the place a position was named as', () => {
    expect(sameLocality(searchedGyor, locatedGyor)).toBe(true);
    expect(sameLocality(locatedGyor, searchedGyor)).toBe(true);
  });

  it('matches a place named in one language with a search result named in another', () => {
    const extent = { south: 48.1, west: 16.2, north: 48.33, east: 16.58 };
    const locatedHu = place('Bécs', 48.2, 16.37, { countryCode: 'AT', extent });
    const searchedEn = place('Vienna', 48.20849, 16.37208, { countryCode: 'AT' });
    const searchedBoth = {
      ...searchedEn,
      translations: {
        hu: { name: 'Bécs', country: 'Ausztria', administrativeAreas: [] },
        en: { name: 'Vienna', country: 'Austria', administrativeAreas: [] },
      },
    };

    expect(sameLocality(locatedHu, searchedEn)).toBe(false);
    expect(sameLocality(locatedHu, searchedBoth)).toBe(true);
    expect(sameLocality(searchedBoth, locatedHu)).toBe(true);
  });

  it('matches two positions named as the same settlement', () => {
    const elsewhereInGyor = place('Győr', 47.7, 17.62, { extent: locatedGyor.extent });

    expect(sameLocality(locatedGyor, elsewhereInGyor)).toBe(true);
  });

  it('always matches an identical identity', () => {
    expect(sameLocality(searchedGyor, { ...searchedGyor, name: 'Renamed' })).toBe(true);
  });

  it('keeps a neighbouring settlement inside the extent apart by its name', () => {
    const neighbour = place('Győrújbarát', 47.6083, 17.6489);

    expect(sameLocality(neighbour, locatedGyor)).toBe(false);
  });

  it('keeps identically named places apart when neither lies in the other’s extent', () => {
    const otherSzentgyorgy = place('Szentgyörgy', 46.3, 17.0);
    const located = place('Szentgyörgy', 47.1, 18.2, {
      extent: { south: 47.05, west: 18.15, north: 47.15, east: 18.25 },
    });

    expect(sameLocality(otherSzentgyorgy, located)).toBe(false);
  });

  it('keeps identically named places in different countries apart', () => {
    const sameNameAbroad = place('Gyor', 47.68333, 17.63512, { countryCode: 'SK' });

    expect(sameLocality(sameNameAbroad, locatedGyor)).toBe(false);
  });

  it('does not merge differing coordinates without an extent, however close', () => {
    expect(sameLocality(searchedGyor, place('Győr', 47.684, 17.636))).toBe(false);
  });

  it('handles an extent crossing the antimeridian', () => {
    const taveuni = place('Taveuni', -16.85, 179.95, {
      countryCode: 'FJ',
      extent: { south: -17.1, west: 179.8, north: -16.6, east: -179.9 },
    });

    expect(sameLocality(place('Taveuni', -16.9, -179.95, { countryCode: 'FJ' }), taveuni)).toBe(
      true,
    );
    expect(sameLocality(place('Taveuni', -16.9, 179.5, { countryCode: 'FJ' }), taveuni)).toBe(
      false,
    );
  });
});

describe('geographicExtent', () => {
  it('decodes a valid extent and leaves a missing one absent', () => {
    expect(geographicExtent({ south: 1, west: 2, north: 3, east: 4 }, 'extent')).toEqual({
      south: 1,
      west: 2,
      north: 3,
      east: 4,
    });
    expect(optionalExtent(undefined, 'extent')).toBeUndefined();
  });

  it.each([
    ['not an object', 'box'],
    ['a missing edge', { south: 1, west: 2, north: 3 }],
    ['an out-of-range latitude', { south: 1, west: 2, north: 91, east: 4 }],
    ['south above north', { south: 3, west: 2, north: 1, east: 4 }],
  ])('rejects %s', (_case, value) => {
    expect(() => optionalExtent(value, 'extent')).toThrow(InvalidResponseError);
  });
});
