import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { locationId, SavedLocation } from '../location/location';
import { DASHBOARD_FAVORITES_LIMIT, FAVORITES_LIMIT, FavoritesStore } from './favorites-store';

function location(index: number): SavedLocation {
  return {
    id: locationId('XX', index, index),
    name: `Example ${index}`,
    country: 'Example country',
    countryCode: 'XX',
    latitude: index,
    longitude: index,
    timezone: null,
    administrativeAreas: [],
  };
}

describe('favorites store', () => {
  it('keeps saved membership and order as the dashboard selection', () => {
    const store = TestBed.inject(FavoritesStore);
    const first = location(1);

    store.add(first);
    store.add(location(2));

    expect(store.entries().map((entry) => entry.location.name)).toEqual(['Example 1', 'Example 2']);
    expect(store.dashboardEntries().map((entry) => entry.location.name)).toEqual([
      'Example 1',
      'Example 2',
    ]);

    store.remove(first.id);

    expect(store.entries().map((entry) => entry.location.id)).toEqual([location(2).id]);
  });

  it('rejects duplicate identities and additions beyond the limit', () => {
    const store = TestBed.inject(FavoritesStore);

    expect(store.add(location(1))).toBe(true);
    expect(store.add({ ...location(1), name: 'Renamed duplicate' })).toBe(false);

    for (let index = 2; index <= FAVORITES_LIMIT; index++) {
      store.add(location(index));
    }

    expect(store.full()).toBe(true);
    expect(store.add(location(FAVORITES_LIMIT + 1))).toBe(false);
    expect(store.entries()).toHaveLength(FAVORITES_LIMIT);
  });

  it('restores entries without duplicates', () => {
    const store = TestBed.inject(FavoritesStore);

    store.restore([
      { location: location(1) },
      { location: location(1) },
      { location: location(2) },
    ]);

    expect(store.entries()).toEqual([{ location: location(1) }, { location: location(2) }]);
  });
});

describe('favorites equivalence', () => {
  const searched: SavedLocation = { ...location(5), name: 'Győr', countryCode: 'HU' };
  const located: SavedLocation = {
    ...location(5.02),
    name: 'Gyor',
    countryCode: 'HU',
    extent: { south: 4.9, west: 4.9, north: 5.1, east: 5.1 },
    origin: 'position',
  };

  it('finds and refuses a settlement saved through the other lookup', () => {
    const store = TestBed.inject(FavoritesStore);
    store.add(searched);

    expect(store.find(located)?.location).toEqual(searched);
    expect(store.add(located)).toBe(false);
    expect(store.entries()).toHaveLength(1);
  });

  it('drops a reliably equivalent stored duplicate and keeps the first in its place', () => {
    const store = TestBed.inject(FavoritesStore);

    store.restore([
      { location: location(1) },
      { location: located },
      { location: location(2) },
      { location: searched },
    ]);

    expect(store.entries().map((entry) => entry.location.id)).toEqual([
      location(1).id,
      located.id,
      location(2).id,
    ]);
  });

  it('keeps stored places whose equivalence cannot be established', () => {
    const store = TestBed.inject(FavoritesStore);
    const nearbyWithoutExtent: SavedLocation = {
      ...location(5.01),
      name: 'Győr',
      countryCode: 'HU',
    };

    store.restore([{ location: searched }, { location: nearbyWithoutExtent }]);

    expect(store.entries()).toHaveLength(2);
  });
});

describe('favorites across languages', () => {
  const hungarian: SavedLocation = {
    ...location(48),
    name: 'Bécs',
    country: 'Ausztria',
    translations: { hu: { name: 'Bécs', country: 'Ausztria', administrativeAreas: [] } },
  };
  const english: SavedLocation = {
    ...location(48),
    name: 'Vienna',
    country: 'Austria',
    translations: { en: { name: 'Vienna', country: 'Austria', administrativeAreas: [] } },
  };

  it('refuses the same place found in the other language', () => {
    const store = TestBed.inject(FavoritesStore);

    expect(store.add(hungarian)).toBe(true);
    expect(store.find(english)?.location).toBe(hungarian);
    expect(store.add(english)).toBe(false);
    expect(store.entries()).toHaveLength(1);
  });

  it('refines a favorite in place without changing the order or other entries', () => {
    const store = TestBed.inject(FavoritesStore);
    store.add(location(1));
    store.add(hungarian);
    store.add(location(2));

    const refined = {
      ...hungarian,
      translations: { ...hungarian.translations, ...english.translations },
    };
    store.refine(refined);
    store.refine({ ...location(3), name: 'Unsaved' });

    expect(store.entries().map((entry) => entry.location)).toEqual([
      location(1),
      refined,
      location(2),
    ]);
  });
});

describe('favorites order', () => {
  function names(store: FavoritesStore): string[] {
    return store.entries().map((entry) => entry.location.name);
  }

  it('moves a favorite to a new dashboard position', () => {
    const store = TestBed.inject(FavoritesStore);
    store.restore([1, 2, 3].map((index) => ({ location: location(index) })));

    expect(store.move(2, 0)).toBe(true);
    expect(names(store)).toEqual(['Example 3', 'Example 1', 'Example 2']);

    expect(store.move(0, 2)).toBe(true);
    expect(names(store)).toEqual(['Example 1', 'Example 2', 'Example 3']);
  });

  it('ignores moves that change nothing or leave the list', () => {
    const store = TestBed.inject(FavoritesStore);
    const before = store.entries();

    expect(store.move(0, 0)).toBe(false);
    store.add(location(1));
    const single = store.entries();

    expect(before).toEqual([]);
    expect(store.move(0, 1)).toBe(false);
    expect(store.move(0, -1)).toBe(false);
    expect(store.move(1, 0)).toBe(false);
    expect(store.entries()).toBe(single);
  });

  it('keeps identically named places with different coordinates as separate favorites', () => {
    const store = TestBed.inject(FavoritesStore);
    const springfield = { ...location(1), name: 'Springfield' };
    const otherSpringfield = { ...location(2), name: 'Springfield' };

    expect(store.add(springfield)).toBe(true);
    expect(store.add(otherSpringfield)).toBe(true);
    expect(store.add({ ...springfield })).toBe(false);
    expect(store.entries()).toHaveLength(2);
  });
});

describe('location identity', () => {
  it('uses the country and rounded coordinates rather than the display name', () => {
    expect(locationId('hu', 47.497_912, 19.040_235)).toBe('HU:47.4979:19.0402');
  });
});

describe('dashboard favorites selection', () => {
  /** Restores favorites 1..count in saved order. */
  function restore(count: number): FavoritesStore {
    const store = TestBed.inject(FavoritesStore);
    store.restore(
      Array.from({ length: count }, (_, index) => ({
        location: location(index + 1),
      })),
    );

    return store;
  }

  function dashboardNames(store: FavoritesStore): string[] {
    return store.dashboardEntries().map((entry) => entry.location.name);
  }

  it('shows nothing without saved favorites', () => {
    expect(dashboardNames(restore(0))).toEqual([]);
  });

  it.each([1, 2, 3, 4])('shows all %i visible favorites in the saved order', (count) => {
    const expected = Array.from({ length: count }, (_, index) => `Example ${index + 1}`);

    expect(dashboardNames(restore(count))).toEqual(expected);
  });

  it.each([5, 6, 12])('shows only the first four of %i visible favorites', (count) => {
    expect(DASHBOARD_FAVORITES_LIMIT).toBe(4);
    expect(dashboardNames(restore(count))).toEqual([
      'Example 1',
      'Example 2',
      'Example 3',
      'Example 4',
    ]);
  });

  it('uses the first four saved favorites and keeps every location', () => {
    const store = restore(10);

    expect(dashboardNames(store)).toEqual(['Example 1', 'Example 2', 'Example 3', 'Example 4']);
    expect(store.entries()).toHaveLength(10);
  });

  it('follows a reorder that brings a later favorite onto the dashboard', () => {
    const store = restore(6);

    store.move(5, 0);

    expect(dashboardNames(store)).toEqual(['Example 6', 'Example 1', 'Example 2', 'Example 3']);
  });

  it('includes the next eligible favorite when a shown one is hidden or removed', () => {
    const store = restore(7);

    store.remove(location(2).id);

    expect(dashboardNames(store)).toEqual(['Example 1', 'Example 3', 'Example 4', 'Example 5']);

    store.remove(location(1).id);

    expect(dashboardNames(store)).toEqual(['Example 3', 'Example 4', 'Example 5', 'Example 6']);
    expect(store.entries()).toHaveLength(5);
  });
});
