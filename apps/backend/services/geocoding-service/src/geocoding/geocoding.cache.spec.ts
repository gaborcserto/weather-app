import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GeocodingLocation } from '@weather-news/contracts';

import { GeocodingCache } from './geocoding.cache';

const location: GeocodingLocation = {
  name: 'Pecs',
  latitude: 46,
  longitude: 18,
  country: null,
  countryCode: 'HU',
  timezone: 'Europe/Budapest',
  administrativeAreas: [],
};

const start = Date.parse('2026-01-01T00:00:00Z');

describe('GeocodingCache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
  });

  afterEach(() => vi.useRealTimers());

  it('expires positive and empty results at their respective TTL and retention boundaries', () => {
    const cache = new GeocodingCache({
      capacity: 2,
      ttlMs: 100,
      retentionMs: 300,
      negativeTtlMs: 20,
    });

    const positive = cache.store('positive', [location]);
    const negative = cache.store('negative', []);

    expect(positive.freshness).toEqual({
      retrievedAt: new Date(start).toISOString(),
      staleAt: new Date(start + 100).toISOString(),
      isStale: false,
    });
    expect(negative.freshness.staleAt).toBe(new Date(start + 20).toISOString());

    vi.setSystemTime(start + 20);

    expect(cache.lookup('negative').status).toBe('missing');
    expect(cache.lookup('positive').status).toBe('fresh');

    vi.setSystemTime(start + 100);

    expect(cache.lookup('positive')).toMatchObject({ status: 'expired', value: positive });

    vi.setSystemTime(start + 300);

    expect(cache.lookup('positive').status).toBe('missing');
  });

  it('evicts the least recently used entry when capacity is reached', () => {
    const cache = new GeocodingCache({
      capacity: 2,
      ttlMs: 100,
      retentionMs: 300,
      negativeTtlMs: 20,
    });

    cache.store('first', [location]);
    cache.store('second', []);
    cache.lookup('first');
    cache.store('third', [location]);

    expect(cache.lookup('first').status).toBe('fresh');
    expect(cache.lookup('second').status).toBe('missing');
    expect(cache.lookup('third').status).toBe('fresh');
  });
});
