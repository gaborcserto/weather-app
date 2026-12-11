import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { of, throwError, type Observable } from 'rxjs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type {
  GeocodingReverseRequest,
  GeocodingLookupResponse,
  GeocodingReverseResponse,
  GeocodingSearchRequest,
  GeocodingSearchResponse,
} from '@weather-news/contracts';

import { GeocodingController } from './geocoding.controller';

const send =
  vi.fn<
    (
      pattern: string,
      request: GeocodingSearchRequest | GeocodingReverseRequest,
    ) => Observable<GeocodingSearchResponse | GeocodingReverseResponse>
  >();

const response: GeocodingSearchResponse = {
  locations: [
    {
      name: 'Budapest',
      latitude: 47.5,
      longitude: 19,
      country: 'Hungary',
      countryCode: 'HU',
      timezone: 'Europe/Budapest',
      administrativeAreas: ['Budapest'],
    },
  ],
  freshness: {
    retrievedAt: '2026-01-01T00:00:00.000Z',
    staleAt: '2026-01-01T00:05:00.000Z',
    isStale: false,
  },
};

@Module({
  controllers: [GeocodingController],
  providers: [{ provide: 'GEOCODING', useValue: { send } }],
})
class TestModule {}

async function closeApp(app: INestApplication): Promise<void> {
  const errors: unknown[] = [];

  try {
    app.getHttpServer().closeAllConnections();
  } catch (error) {
    errors.push(error);
  }

  try {
    await app.close();
  } catch (error) {
    errors.push(error);
  }

  if (errors.length) {
    throw new AggregateError(errors, 'HTTP cleanup failed', { cause: errors[0] });
  }
}

it('retains both HTTP cleanup failures', async () => {
  const connectionError = new Error('connections');
  const appError = new Error('app');
  const close = vi.fn().mockRejectedValue(appError);

  const app = {
    getHttpServer: () => ({
      closeAllConnections: () => {
        throw connectionError;
      },
    }),
    close,
  } as unknown as INestApplication;

  await expect(closeApp(app)).rejects.toMatchObject({ errors: [connectionError, appError] });

  expect(close).toHaveBeenCalledTimes(1);
});

describe('geocoding HTTP route', () => {
  let app: INestApplication;
  let url: string;
  let reverseUrl: string;
  let locationsUrl: string;

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });

    try {
      await app.listen(0, '127.0.0.1');
      const address = app.getHttpServer().address();

      if (!address || typeof address === 'string') {
        throw new Error('Missing address');
      }

      url = `http://127.0.0.1:${address.port}/api/v1/geocoding/search`;
      reverseUrl = `http://127.0.0.1:${address.port}/api/v1/geocoding/reverse`;
      locationsUrl = `http://127.0.0.1:${address.port}/api/v1/geocoding/locations`;
    } catch (error) {
      try {
        await app.close();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Setup and cleanup failed', {
          cause: cleanupError,
        });
      }

      throw error;
    }
  });

  afterEach(() => send.mockReset());

  afterAll(async () => {
    if (!app) {
      return;
    }

    await closeApp(app);
  });

  it('forwards a valid request with the default limit and returns its response', async () => {
    send.mockReturnValue(of(response));

    const result = await fetch(`${url}?query=Budapest&language=hu`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(response);
    expect(send).toHaveBeenCalledWith('geocoding.search', {
      requestId: undefined,
      query: 'Budapest',
      language: 'hu',
      limit: 10,
    });
  });

  it.each([
    'query=ab&language=hu',
    'query=Budapest&language=fr',
    'query=Budapest&language=hu&limit=11',
    'query=Budapest&language=hu&extra=1',
  ])('rejects invalid input before sending TCP: %s', async (query) => {
    const result = await fetch(`${url}?${query}`, { signal: AbortSignal.timeout(3000) });

    expect(result.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('normalizes decomposed Unicode before sending TCP', async () => {
    send.mockReturnValue(of(response));

    const query = new URLSearchParams({ query: 'Pe\u0301cs', language: 'hu' });

    const result = await fetch(`${url}?${query}`, { signal: AbortSignal.timeout(3000) });

    expect(result.status).toBe(200);
    expect(send).toHaveBeenCalledWith(
      'geocoding.search',
      expect.objectContaining({ query: 'P\u00e9cs' }),
    );
  });

  it('maps service validation failures to 400', async () => {
    send.mockReturnValue(throwError(() => ({ code: 'INVALID_GEOCODING_REQUEST' })));

    const result = await fetch(`${url}?query=Budapest&language=en`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(400);
  });

  it.each([
    ['PROVIDER_INVALID_RESPONSE', 502],
    ['PROVIDER_TIMEOUT', 504],
    ['PROVIDER_UNAVAILABLE', 503],
    ['INTERNAL_ERROR', 500],
  ])('maps %s to HTTP %i', async (code, status) => {
    send.mockReturnValue(throwError(() => ({ code })));

    const result = await fetch(`${url}?query=Budapest&language=en`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(status);
    expect(await result.json()).toMatchObject({ code });
  });

  it('maps downstream failures to 503', async () => {
    send.mockReturnValue(throwError(() => new Error('offline')));

    const result = await fetch(`${url}?query=Budapest&language=en`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(503);
  });

  it('forwards a valid reverse lookup with numeric coordinates and returns its response', async () => {
    const place: GeocodingReverseResponse = {
      location: {
        name: 'Budapest',
        latitude: 47.5,
        longitude: -19.04,
        country: 'Hungary',
        countryCode: 'HU',
        timezone: null,
        administrativeAreas: [],
      },
      freshness: response.freshness,
    };
    send.mockReturnValue(of(place));

    const result = await fetch(`${reverseUrl}?latitude=47.5&longitude=-19.04&language=en`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(place);
    expect(send).toHaveBeenCalledWith('geocoding.reverse', {
      requestId: undefined,
      latitude: 47.5,
      longitude: -19.04,
      language: 'en',
    });
  });

  it.each([
    'latitude=91&longitude=19&language=en',
    'latitude=47.5&longitude=180.5&language=en',
    'latitude=4.75e1&longitude=19&language=en',
    'latitude=0x2F&longitude=19&language=en',
    'latitude=&longitude=19&language=en',
    'latitude=47.5&longitude=19&language=de',
    'latitude=47.5&longitude=19&language=en&extra=1',
    'latitude=47.5&latitude=48&longitude=19&language=en',
    'longitude=19&language=en',
  ])('rejects an invalid reverse lookup before sending TCP: %s', async (query) => {
    const result = await fetch(`${reverseUrl}?${query}`, { signal: AbortSignal.timeout(3000) });

    expect(result.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('maps reverse lookup provider failures like search failures', async () => {
    send.mockReturnValue(throwError(() => ({ code: 'PROVIDER_UNAVAILABLE' })));

    const result = await fetch(`${reverseUrl}?latitude=47.5&longitude=19&language=hu`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
  });

  it('forwards a valid location lookup and returns its response', async () => {
    const lookup: GeocodingLookupResponse = {
      location: {
        id: 2761369,
        name: 'Bécs',
        latitude: 48.20849,
        longitude: 16.37208,
        country: 'Ausztria',
        countryCode: 'AT',
        timezone: 'Europe/Vienna',
        administrativeAreas: ['Wien'],
      },
      freshness: response.freshness,
    };
    send.mockReturnValue(of(lookup));

    const result = await fetch(`${locationsUrl}/2761369?language=hu`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(lookup);
    expect(send).toHaveBeenCalledWith('geocoding.lookup', {
      requestId: undefined,
      id: 2761369,
      language: 'hu',
    });
  });

  it.each([
    '0?language=hu',
    '-1?language=hu',
    '01?language=hu',
    '1.5?language=hu',
    '1e3?language=hu',
    '99999999999999999?language=hu',
    'abc?language=hu',
    '1?language=fr',
    '1',
    '1?language=hu&extra=1',
    '1?language=hu&language=en',
  ])('rejects an invalid location lookup before sending TCP: %s', async (path) => {
    const result = await fetch(`${locationsUrl}/${path}`, { signal: AbortSignal.timeout(3000) });

    expect(result.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('maps location lookup failures like search failures', async () => {
    send.mockReturnValue(throwError(() => ({ code: 'PROVIDER_TIMEOUT' })));

    const result = await fetch(`${locationsUrl}/2761369?language=en`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(504);
    expect(await result.json()).toMatchObject({ code: 'PROVIDER_TIMEOUT' });
  });
});
