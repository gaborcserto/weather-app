import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProviderTransportError } from '@weather-news/backend-common';
import type { GeocodingSearchRequest } from '@weather-news/contracts';

import { OpenMeteoGeocodingClient } from './open-meteo.client';
import { OpenMeteoGeocodingProvider } from './open-meteo.geocoding-provider';

const request: GeocodingSearchRequest = {
  requestId: 'test',
  query: 'Budapest',
  language: 'hu',
  limit: 10,
};

function setup() {
  const client = new OpenMeteoGeocodingClient();
  const search = vi.spyOn(client, 'search');

  return { search, provider: new OpenMeteoGeocodingProvider(client) };
}

describe('OpenMeteoGeocodingProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('passes the normalized search to the client and returns its locations', async () => {
    const { provider, search } = setup();
    search.mockResolvedValue([]);

    await expect(provider.search(request)).resolves.toEqual([]);
    expect(search).toHaveBeenCalledWith('Budapest', 'hu', 10, expect.any(AbortSignal));
  });

  it.each([
    [new ProviderTransportError('INVALID_RESPONSE'), 'PROVIDER_INVALID_RESPONSE', true],
    [new ProviderTransportError('HTTP_ERROR', 400), 'PROVIDER_UNAVAILABLE', false],
    [new Error('unexpected'), 'INTERNAL_ERROR', false],
  ])('translates a provider failure without exposing it', async (failure, reason, recoverable) => {
    const { provider, search } = setup();
    search.mockRejectedValue(failure);

    await expect(provider.search(request)).rejects.toMatchObject({ reason, recoverable });
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('retries a transient failure with the existing policy', async () => {
    const { provider, search } = setup();
    search.mockRejectedValueOnce(new ProviderTransportError('NETWORK_ERROR')).mockResolvedValue([]);

    const result = provider.search(request);
    await vi.advanceTimersByTimeAsync(1000);

    await expect(result).resolves.toEqual([]);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('translates a deadline into a recoverable provider timeout', async () => {
    const { provider, search } = setup();
    search.mockImplementation(() => new Promise(() => {}));

    const assertion = expect(provider.search(request)).rejects.toMatchObject({
      reason: 'PROVIDER_TIMEOUT',
      recoverable: true,
    });

    await vi.advanceTimersByTimeAsync(2800);
    await assertion;
  });

  it('enforces the provider budget and recovers when its window expires', async () => {
    const previous = process.env.GEOCODING_PROVIDER_BUDGET_MINUTE;
    process.env.GEOCODING_PROVIDER_BUDGET_MINUTE = '1';

    try {
      const { provider, search } = setup();
      search.mockResolvedValue([]);
      await provider.search(request);

      await expect(provider.search(request)).rejects.toMatchObject({
        reason: 'PROVIDER_UNAVAILABLE',
        recoverable: true,
      });
      expect(search).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(60_000);

      await expect(provider.search(request)).resolves.toEqual([]);
      expect(search).toHaveBeenCalledTimes(2);
    } finally {
      if (previous === undefined) {
        delete process.env.GEOCODING_PROVIDER_BUDGET_MINUTE;
      } else {
        process.env.GEOCODING_PROVIDER_BUDGET_MINUTE = previous;
      }
    }
  });

  it('limits concurrent provider calls and releases queued work', async () => {
    const previous = process.env.GEOCODING_PROVIDER_CONCURRENCY;
    process.env.GEOCODING_PROVIDER_CONCURRENCY = '1';

    try {
      const { provider, search } = setup();

      let release: (locations: []) => void = () => {
        throw new Error('Search did not start');
      };

      search
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              release = resolve;
            }),
        )
        .mockResolvedValueOnce([]);

      const first = provider.search(request);
      const second = provider.search({ ...request, query: 'Debrecen' });

      expect(search).toHaveBeenCalledTimes(1);

      release([]);

      await expect(first).resolves.toEqual([]);
      await expect(second).resolves.toEqual([]);
      expect(search).toHaveBeenCalledTimes(2);
    } finally {
      if (previous === undefined) {
        delete process.env.GEOCODING_PROVIDER_CONCURRENCY;
      } else {
        process.env.GEOCODING_PROVIDER_CONCURRENCY = previous;
      }
    }
  });

  it('honors a rate-limit cooldown before contacting the provider again', async () => {
    const { provider, search } = setup();
    search
      .mockRejectedValueOnce(new ProviderTransportError('HTTP_ERROR', 429, 120_000))
      .mockResolvedValue([]);

    await expect(provider.search(request)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
      recoverable: true,
    });

    vi.advanceTimersByTime(60_000);

    await expect(provider.search(request)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
      recoverable: true,
    });
    expect(search).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);

    await expect(provider.search(request)).resolves.toEqual([]);
    expect(search).toHaveBeenCalledTimes(2);
  });
});
