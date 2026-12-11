import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GeocodingLocation, GeocodingSearchRequest } from '@weather-news/contracts';

import { GeocodingProviderFailure, type GeocodingProvider } from './geocoding.provider';
import { GeocodingService } from './geocoding.service';

const request: GeocodingSearchRequest = {
  requestId: 'test',
  query: 'Budapest',
  language: 'en',
  limit: 10,
};

const location: GeocodingLocation = {
  name: 'Budapest',
  latitude: 47.5,
  longitude: 19,
  country: null,
  countryCode: 'HU',
  timezone: 'Europe/Budapest',
  administrativeAreas: [],
};

const start = Date.parse('2026-01-01T00:00:00Z');
const day = 24 * 60 * 60_000;

function setup() {
  const search = vi.fn<GeocodingProvider['search']>();

  const lookup = vi.fn<GeocodingProvider['lookup']>();

  return { search, service: new GeocodingService({ search, lookup }) };
}

describe('GeocodingService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('coalesces concurrent searches and caches the result', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([location]);

    const [first, second] = await Promise.all([service.search(request), service.search(request)]);
    const cached = await service.search(request);

    expect(first.locations).toEqual([location]);
    expect(second).toEqual(first);
    expect(cached).toEqual(first);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('shares an in-flight failure and releases the key for recovery', async () => {
    const { service, search } = setup();

    let rejectSearch: (error: Error) => void = () => {
      throw new Error('Search did not start');
    };

    search
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectSearch = reject;
          }),
      )
      .mockResolvedValueOnce([location]);

    const first = service.search(request);
    const second = service.search(request);
    const firstFailure = expect(first).rejects.toMatchObject({ reason: 'PROVIDER_UNAVAILABLE' });
    const secondFailure = expect(second).rejects.toMatchObject({ reason: 'PROVIDER_UNAVAILABLE' });
    rejectSearch(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true));
    await Promise.all([firstFailure, secondFailure]);

    await expect(service.search(request)).resolves.toMatchObject({ locations: [location] });
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('keeps language in the cache key', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([location]);

    await service.search(request);
    await service.search({ ...request, language: 'hu' });

    expect(search).toHaveBeenCalledTimes(2);
    expect(search).toHaveBeenLastCalledWith({ ...request, language: 'hu' });
  });

  it('normalizes equivalent Unicode queries before cache and provider use', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([location]);

    await service.search({ ...request, query: 'Pe\u0301cs' });
    await service.search({ ...request, query: 'P\u00e9cs' });

    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith({ ...request, query: 'P\u00e9cs' });
  });

  it('keeps accented and unaccented queries and different limits separate', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([location]);

    await service.search({ ...request, query: 'P\u00e9cs' });
    await service.search({ ...request, query: 'Pecs' });
    await service.search({ ...request, query: 'P\u00e9cs', limit: 5 });

    expect(search).toHaveBeenCalledTimes(3);
    expect(search).toHaveBeenNthCalledWith(1, { ...request, query: 'P\u00e9cs' });
  });

  it('refreshes positive results at expiry and caches the refreshed value', async () => {
    const { service, search } = setup();
    search.mockResolvedValueOnce([location]).mockResolvedValueOnce([]);

    const original = await service.search(request);
    vi.setSystemTime(start + day - 1);

    expect(await service.search(request)).toEqual(original);

    vi.setSystemTime(start + day);
    const refreshed = await service.search(request);

    expect(refreshed.locations).toEqual([]);
    expect(refreshed.freshness.retrievedAt).toBe(new Date(start + day).toISOString());
    expect(await service.search(request)).toEqual(refreshed);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it.each(['PROVIDER_INVALID_RESPONSE', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT'] as const)(
    'does not cache %s failures and recovers on the next search',
    async (reason) => {
      const { service, search } = setup();
      search
        .mockRejectedValueOnce(new GeocodingProviderFailure(reason, true))
        .mockResolvedValueOnce([location]);

      await expect(service.search(request)).rejects.toMatchObject({ reason });
      await expect(service.search(request)).resolves.toMatchObject({ locations: [location] });
      expect(search).toHaveBeenCalledTimes(2);
    },
  );

  it('does not serve an expired empty result during provider failure', async () => {
    const { service, search } = setup();
    search
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true))
      .mockResolvedValueOnce([location]);

    await service.search(request);
    vi.setSystemTime(start + 5 * 60_000);

    await expect(service.search(request)).rejects.toMatchObject({ reason: 'PROVIDER_UNAVAILABLE' });
    await expect(service.search(request)).resolves.toMatchObject({ locations: [location] });
    expect(search).toHaveBeenCalledTimes(3);
  });

  it('keeps differently cased provider queries separate', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([location]);

    await service.search(request);
    await service.search({ ...request, query: 'budapest' });

    expect(search).toHaveBeenCalledTimes(2);
  });

  it('returns retained data with original timestamps after a provider failure', async () => {
    const { service, search } = setup();
    search
      .mockResolvedValueOnce([location])
      .mockRejectedValue(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true));

    const original = await service.search(request);
    vi.setSystemTime(start + day);

    const stale = await service.search(request);

    expect(stale.locations).toEqual([location]);
    expect(stale.freshness).toEqual({ ...original.freshness, isStale: true });
  });

  it('does not return data that expires while a refresh is in flight', async () => {
    const { service, search } = setup();

    let rejectRefresh: (reason: Error) => void = () => {
      throw new Error('Refresh did not start');
    };

    search.mockResolvedValueOnce([location]).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectRefresh = reject;
        }),
    );

    await service.search(request);
    vi.setSystemTime(start + 7 * day - 1);
    const result = service.search(request);

    vi.setSystemTime(start + 7 * day);
    rejectRefresh(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true));

    await expect(result).rejects.toMatchObject({ reason: 'PROVIDER_UNAVAILABLE' });
  });

  it.each([
    new Error('programming error'),
    new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', false),
  ])('does not hide non-recoverable failures behind stale data', async (failure) => {
    const { service, search } = setup();
    search.mockResolvedValueOnce([location]).mockRejectedValueOnce(failure);

    await service.search(request);
    vi.setSystemTime(start + day);

    await expect(service.search(request)).rejects.toBe(failure);
  });

  it('rejects invalid requests before contacting the provider', () => {
    const { service, search } = setup();

    expect(() => service.search({ ...request, query: 'ab' })).toThrow('Invalid geocoding request');
    expect(search).not.toHaveBeenCalled();
  });

  it.each(['a😀', 'abc\u0000', 'ab\uD800'])('rejects invalid Unicode queries', (query) => {
    const { service, search } = setup();

    expect(() => service.search({ ...request, query })).toThrow('Invalid geocoding request');
    expect(search).not.toHaveBeenCalled();
  });

  it('caches empty results briefly and refreshes after expiry', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([]);

    await service.search(request);
    await service.search(request);

    expect(search).toHaveBeenCalledTimes(1);

    vi.setSystemTime(start + 5 * 60_000);
    await service.search(request);

    expect(search).toHaveBeenCalledTimes(2);
  });
});
