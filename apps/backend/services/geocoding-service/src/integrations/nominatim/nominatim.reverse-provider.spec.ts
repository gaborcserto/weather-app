import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GeocodingLocation, GeocodingReverseRequest } from '@weather-news/contracts';

import { ReverseGeocodingService } from '../../geocoding/reverse-geocoding.service';
import { NominatimReverseClient } from './nominatim.client';
import { NominatimReverseProvider } from './nominatim.reverse-provider';

const place: GeocodingLocation = {
  name: 'Győr',
  latitude: 47.68,
  longitude: 17.63,
  country: 'Magyarország',
  countryCode: 'HU',
  administrativeAreas: [],
  timezone: null,
};

function request(latitude: number): GeocodingReverseRequest {
  return { requestId: 'test', latitude, longitude: 17.63, language: 'hu' };
}

/** A client whose lookups resolve after `durationMs`, recording when each one started. */
function timedClient(durationMs: number) {
  const starts: number[] = [];
  const client = new NominatimReverseClient();
  const reverse = vi
    .spyOn(client, 'reverse')
    .mockImplementation(async (coordinates: Pick<GeocodingReverseRequest, 'latitude'>) => {
      starts.push(Date.now());
      await new Promise((resolve) => setTimeout(resolve, durationMs));

      return { ...place, latitude: coordinates.latitude };
    });

  return { starts, reverse, provider: new NominatimReverseProvider(client) };
}

describe('NominatimReverseProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01T00:00:00Z') });
    vi.stubEnv('REVERSE_GEOCODING_CONTACT', 'test@example.com');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('starts concurrent outbound requests at least one second apart', async () => {
    const { starts, provider } = timedClient(100);

    const lookups = [47.1, 47.2].map((latitude) => provider.reverse(request(latitude)));
    await vi.runAllTimersAsync();
    await Promise.all(lookups);

    expect(starts).toHaveLength(2);
    expect((starts[1] ?? 0) - (starts[0] ?? 0)).toBeGreaterThanOrEqual(1000);
  });

  it('refuses a request that cannot start in time instead of queueing it past its deadline', async () => {
    const { starts, provider } = timedClient(100);

    const lookups = [47.1, 47.2, 47.3].map((latitude) =>
      provider.reverse(request(latitude)).then(
        () => 'named',
        (error: unknown) => error,
      ),
    );
    await vi.runAllTimersAsync();
    const outcomes = await Promise.all(lookups);

    expect(outcomes.slice(0, 2)).toEqual(['named', 'named']);
    expect(outcomes[2]).toMatchObject({ reason: 'PROVIDER_UNAVAILABLE', recoverable: true });
    expect(starts).toHaveLength(2);
  });

  it('answers cached positions without waiting for a request slot', async () => {
    const { reverse, provider } = timedClient(100);
    const service = new ReverseGeocodingService(provider);

    const first = service.reverse(request(47.1));
    await vi.runAllTimersAsync();
    await first;
    const startedAt = Date.now();
    await service.reverse(request(47.1));

    expect(Date.now()).toBe(startedAt);
    expect(reverse).toHaveBeenCalledTimes(1);
  });
});
