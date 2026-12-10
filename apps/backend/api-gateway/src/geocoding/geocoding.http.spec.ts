import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { of, throwError, type Observable } from 'rxjs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { GeocodingSearchRequest, GeocodingSearchResponse } from '@weather-news/contracts';

import { GeocodingController } from './geocoding.controller';

const send =
  vi.fn<
    (pattern: string, request: GeocodingSearchRequest) => Observable<GeocodingSearchResponse>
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

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });

    try {
      await app.listen(0, '127.0.0.1');
      const address = app.getHttpServer().address();

      if (!address || typeof address === 'string') {
        throw new Error('Missing address');
      }

      url = `http://127.0.0.1:${address.port}/api/v1/geocoding/search`;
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
});
