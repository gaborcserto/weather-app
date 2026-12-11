import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GeocodingLocation, GeocodingLookupRequest } from '@weather-news/contracts';

import { GeocodingProviderFailure, type GeocodingProvider } from './geocoding.provider';
import { GeocodingService } from './geocoding.service';

const vienna = (name: string, country: string): GeocodingLocation => ({
  id: 2761369,
  name,
  latitude: 48.20849,
  longitude: 16.37208,
  country,
  countryCode: 'AT',
  timezone: 'Europe/Vienna',
  administrativeAreas: [],
});
const hungarian: GeocodingLookupRequest = { requestId: 'test', id: 2761369, language: 'hu' };
const english: GeocodingLookupRequest = { ...hungarian, language: 'en' };

function setup() {
  const search = vi.fn<GeocodingProvider['search']>();
  const lookup = vi.fn<GeocodingProvider['lookup']>();

  return { search, lookup, service: new GeocodingService({ search, lookup }) };
}

describe('GeocodingService lookup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces concurrent lookups for one ID and language and caches the answer', async () => {
    const { service, lookup } = setup();
    lookup.mockResolvedValue(vienna('Bécs', 'Ausztria'));

    const [first, second] = await Promise.all([
      service.lookup(hungarian),
      service.lookup(hungarian),
    ]);
    const cached = await service.lookup(hungarian);

    expect(first.location).toEqual(vienna('Bécs', 'Ausztria'));
    expect(second).toEqual(first);
    expect(cached).toEqual(first);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith({ requestId: 'test', id: 2761369, language: 'hu' });
  });

  it('keeps each language in its own cache entry', async () => {
    const { service, lookup } = setup();
    lookup.mockImplementation(({ language }) =>
      Promise.resolve(language === 'hu' ? vienna('Bécs', 'Ausztria') : vienna('Vienna', 'Austria')),
    );

    expect((await service.lookup(hungarian)).location?.name).toBe('Bécs');
    expect((await service.lookup(english)).location?.name).toBe('Vienna');
    expect((await service.lookup(hungarian)).location?.name).toBe('Bécs');
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('does not share entries with searches', async () => {
    const { service, lookup, search } = setup();
    lookup.mockResolvedValue(vienna('Bécs', 'Ausztria'));
    search.mockResolvedValue([vienna('Bécs', 'Ausztria')]);

    await service.lookup(hungarian);
    await service.search({ requestId: 'test', query: '2761369', language: 'hu', limit: 10 });

    expect(lookup).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('returns null for an unknown ID and caches it briefly', async () => {
    const { service, lookup } = setup();
    lookup.mockResolvedValue(null);

    expect((await service.lookup(hungarian)).location).toBeNull();
    expect((await service.lookup(hungarian)).location).toBeNull();
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('propagates provider failures without caching them', async () => {
    const { service, lookup } = setup();
    lookup
      .mockRejectedValueOnce(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true))
      .mockResolvedValueOnce(vienna('Bécs', 'Ausztria'));

    await expect(service.lookup(hungarian)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    expect((await service.lookup(hungarian)).location?.name).toBe('Bécs');
  });

  it.each([
    { id: 0, language: 'hu' },
    { id: 1.5, language: 'hu' },
    { id: 1, language: 'fr' },
  ])('rejects invalid lookups before contacting the provider: %o', async (invalid) => {
    const { service, lookup } = setup();

    await expect(
      service.lookup({ requestId: 'test', ...invalid } as GeocodingLookupRequest),
    ).rejects.toThrow('Invalid geocoding request');
    expect(lookup).not.toHaveBeenCalled();
  });
});
