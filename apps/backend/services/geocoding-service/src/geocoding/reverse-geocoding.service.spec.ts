import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GeocodingLocation, GeocodingReverseRequest } from '@weather-news/contracts';

import { GeocodingProviderFailure, type ReverseGeocodingProvider } from './geocoding.provider';
import { ReverseGeocodingService } from './reverse-geocoding.service';

const request: GeocodingReverseRequest = {
  requestId: 'test',
  latitude: 47.5,
  longitude: 19.04,
  language: 'hu',
};

const budapest: GeocodingLocation = {
  name: 'Budapest',
  latitude: 47.5,
  longitude: 19.04,
  country: 'Magyarország',
  countryCode: 'HU',
  administrativeAreas: [],
  timezone: null,
};

const start = Date.parse('2026-01-01T00:00:00Z');
const day = 24 * 60 * 60_000;

function setup() {
  const reverse = vi.fn<ReverseGeocodingProvider['reverse']>();

  return { reverse, service: new ReverseGeocodingService({ reverse }) };
}

describe('ReverseGeocodingService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('coalesces concurrent lookups of one position and caches the place', async () => {
    const { service, reverse } = setup();
    reverse.mockResolvedValue(budapest);

    const [first, second] = await Promise.all([service.reverse(request), service.reverse(request)]);
    const cached = await service.reverse(request);

    expect(first.location).toEqual(budapest);
    expect(second).toEqual(first);
    expect(cached).toEqual(first);
    expect(reverse).toHaveBeenCalledTimes(1);
    expect(reverse).toHaveBeenCalledWith(request);
  });

  it('keeps language and position in the cache key', async () => {
    const { service, reverse } = setup();
    reverse.mockResolvedValue(budapest);

    await service.reverse(request);
    await service.reverse({ ...request, language: 'en' });
    await service.reverse({ ...request, latitude: 47.51 });

    expect(reverse).toHaveBeenCalledTimes(3);
  });

  it('returns a null location when no named place is known, and caches that only briefly', async () => {
    const { service, reverse } = setup();
    reverse.mockResolvedValue(null);

    await expect(service.reverse(request)).resolves.toMatchObject({ location: null });
    await service.reverse(request);
    expect(reverse).toHaveBeenCalledTimes(1);

    vi.setSystemTime(start + 5 * 60_000);
    await service.reverse(request);
    expect(reverse).toHaveBeenCalledTimes(2);
  });

  it('serves the retained place as stale after a recoverable provider failure', async () => {
    const { service, reverse } = setup();
    reverse.mockResolvedValueOnce(budapest);
    const fresh = await service.reverse(request);

    vi.setSystemTime(start + day);
    reverse.mockRejectedValueOnce(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true));

    await expect(service.reverse(request)).resolves.toEqual({
      location: budapest,
      freshness: { ...fresh.freshness, isStale: true },
    });
  });

  it('propagates a failure when nothing usable is retained', async () => {
    const { service, reverse } = setup();
    reverse.mockRejectedValue(new GeocodingProviderFailure('PROVIDER_TIMEOUT', true));

    await expect(service.reverse(request)).rejects.toMatchObject({ reason: 'PROVIDER_TIMEOUT' });
  });

  it('rejects invalid coordinates before contacting the provider', async () => {
    const { service, reverse } = setup();

    await expect(service.reverse({ ...request, latitude: 91 })).rejects.toThrow(
      'Invalid geocoding request',
    );
    expect(reverse).not.toHaveBeenCalled();
  });
});
