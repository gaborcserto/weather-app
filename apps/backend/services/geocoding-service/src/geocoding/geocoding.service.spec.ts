import { ProviderTransportError } from '@weather-news/backend-common';
import type { GeocodingLocation, GeocodingSearchRequest } from '@weather-news/contracts';
import { OpenMeteoGeocodingClient } from '../integrations/open-meteo/open-meteo.client';
import { GeocodingService } from './geocoding.service';

const request: GeocodingSearchRequest = {
  requestId: 'test',
  query: 'Budapest',
  language: 'en',
  limit: 10,
};
const location: GeocodingLocation = {
  id: '1',
  name: 'Budapest',
  latitude: 47.5,
  longitude: 19,
  country: null,
  countryCode: 'HU',
  timezone: 'Europe/Budapest',
  admin1: null,
  admin2: null,
  admin3: null,
  admin4: null,
};
const start = Date.parse('2026-01-01T00:00:00Z');
const day = 24 * 60 * 60_000;

function setup() {
  const client = new OpenMeteoGeocodingClient();
  const search = jest.spyOn(client, 'search');

  return { search, service: new GeocodingService(client) };
}

describe('GeocodingService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(start);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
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

  it('keeps language in the cache key', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([location]);

    await service.search(request);
    await service.search({ ...request, language: 'hu' });

    expect(search).toHaveBeenCalledTimes(2);
    expect(search).toHaveBeenLastCalledWith('Budapest', 'hu', 10, expect.any(AbortSignal));
  });

  it('normalizes equivalent Unicode queries before cache and provider use', async () => {
    const { service, search } = setup();
    search.mockResolvedValue([location]);

    await service.search({ ...request, query: 'Pe\u0301cs' });
    await service.search({ ...request, query: 'P\u00e9cs' });

    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('P\u00e9cs', 'en', 10, expect.any(AbortSignal));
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
      .mockRejectedValue(new ProviderTransportError('HTTP_ERROR', 429));

    const original = await service.search(request);
    jest.setSystemTime(start + day);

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
    jest.setSystemTime(start + 7 * day - 1);
    const result = service.search(request);

    jest.setSystemTime(start + 7 * day);
    rejectRefresh(new ProviderTransportError('HTTP_ERROR', 429));

    await expect(result).rejects.toMatchObject({ code: 'HTTP_ERROR', status: 429 });
  });

  it.each([new Error('programming error'), new ProviderTransportError('HTTP_ERROR', 400)])(
    'does not hide non-recoverable failures behind stale data',
    async (failure) => {
      const { service, search } = setup();
      search.mockResolvedValueOnce([location]).mockRejectedValueOnce(failure);

      await service.search(request);
      jest.setSystemTime(start + day);

      await expect(service.search(request)).rejects.toBe(failure);
    },
  );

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

    jest.setSystemTime(start + 5 * 60_000);
    await service.search(request);

    expect(search).toHaveBeenCalledTimes(2);
  });

  it('honors a rate-limit cooldown before contacting the provider again', async () => {
    const { service, search } = setup();
    search
      .mockRejectedValueOnce(new ProviderTransportError('HTTP_ERROR', 429, 120_000))
      .mockResolvedValue([]);

    await expect(service.search(request)).rejects.toMatchObject({ status: 429 });

    jest.setSystemTime(start + 60_000);
    await expect(service.search({ ...request, query: 'Debrecen' })).rejects.toThrow(
      'budget exhausted',
    );
    expect(search).toHaveBeenCalledTimes(1);

    jest.setSystemTime(start + 120_000);
    await service.search({ ...request, query: 'Debrecen' });

    expect(search).toHaveBeenCalledTimes(2);
  });
});
