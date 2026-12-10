import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { locationId, SavedLocation } from '../location/location';
import { FAVORITES_LIMIT, FavoritesStore } from './favorites-store';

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
  it('keeps saved membership separate from dashboard visibility', () => {
    const store = TestBed.inject(FavoritesStore);
    const first = location(1);

    store.add(first);
    store.add(location(2));
    store.setVisible(first.id, false);

    expect(store.entries().map((entry) => entry.location.name)).toEqual(['Example 1', 'Example 2']);
    expect(store.visibleEntries().map((entry) => entry.location.name)).toEqual(['Example 2']);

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
      { location: location(1), visible: false },
      { location: location(1), visible: true },
      { location: location(2), visible: true },
    ]);

    expect(store.entries()).toEqual([
      { location: location(1), visible: false },
      { location: location(2), visible: true },
    ]);
  });
});

describe('location identity', () => {
  it('uses the country and rounded coordinates rather than the display name', () => {
    expect(locationId('hu', 47.497_912, 19.040_235)).toBe('HU:47.4979:19.0402');
  });
});
