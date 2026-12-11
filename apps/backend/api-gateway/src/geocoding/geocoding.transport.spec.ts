import { type DynamicModule, type INestMicroservice, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import { describe, expect, it, vi } from 'vitest';

import type {
  GeocodingLocation,
  GeocodingLookupRequest,
  GeocodingSearchRequest,
  GeocodingUnavailableReason,
} from '@weather-news/contracts';

import {
  startTcpService,
  startControlledPeer,
  startGateway,
  requestGateway,
} from '../test-support/gateway-transport';
import { withCleanup, type Cleanup } from '../test-support/transport-lifecycle';

const search = vi.fn<(request: GeocodingSearchRequest) => Promise<GeocodingLocation[]>>();
const lookup = vi.fn<(request: GeocodingLookupRequest) => Promise<GeocodingLocation | null>>();

const location: GeocodingLocation = {
  name: 'Pecs',
  latitude: 46,
  longitude: 18,
  country: 'Hungary',
  countryCode: 'HU',
  timezone: 'Europe/Budapest',
  administrativeAreas: ['Baranya'],
};

class TestGeocodingModule {}

let GeocodingService: Type<{ search(request: GeocodingSearchRequest): Promise<unknown> }>;
let GeocodingProviderFailure: new (
  reason: GeocodingUnavailableReason,
  recoverable: boolean,
) => Error;

async function geocodingModule(): Promise<DynamicModule> {
  // Load sequentially: concurrent loads can evaluate a shared module twice and break DI identity.
  const controller = await vi.importActual<{ GeocodingController: Type<unknown> }>(
    '../../../services/geocoding-service/src/geocoding/geocoding.controller',
  );
  const service = await vi.importActual<{
    GeocodingService: Type<{ search(request: GeocodingSearchRequest): Promise<unknown> }>;
  }>('../../../services/geocoding-service/src/geocoding/geocoding.service');
  const app = await vi.importActual<{ AppController: Type<unknown> }>(
    '../../../services/geocoding-service/src/app.module',
  );
  const provider = await vi.importActual<{
    GEOCODING_PROVIDER: symbol;
    GeocodingProviderFailure: new (
      reason: GeocodingUnavailableReason,
      recoverable: boolean,
    ) => Error;
  }>('../../../services/geocoding-service/src/geocoding/geocoding.provider');
  GeocodingService = service.GeocodingService;
  GeocodingProviderFailure = provider.GeocodingProviderFailure;

  return {
    module: TestGeocodingModule,
    controllers: [app.AppController, controller.GeocodingController],
    providers: [
      GeocodingService,
      { provide: provider.GEOCODING_PROVIDER, useValue: { search, lookup } },
    ],
  };
}

type GeocodingHarness = {
  service: INestMicroservice;
  get(path: string): Promise<Response>;
  register(cleanup: Cleanup): void;
};

async function withGeocoding(run: (harness: GeocodingHarness) => Promise<void>): Promise<void> {
  await withCleanup(async (register) => {
    const env = {
      TCP_TIMEOUT_MS: '1000',
      GEOCODING_PROVIDER_DEADLINE_MS: '500',
      GEOCODING_CACHE_TTL_MS: '1000',
      GEOCODING_CACHE_RETENTION_MS: '60000',
    };

    const previous = new Map(Object.keys(env).map((key) => [key, process.env[key]]));

    register(() => {
      for (const [key, value] of previous) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    });

    Object.assign(process.env, env);

    const now = vi.spyOn(Date, 'now');
    register(() => now.mockRestore());
    search.mockReset().mockResolvedValue([location]);
    lookup
      .mockReset()
      .mockImplementation(({ id, language }) =>
        Promise.resolve({ ...location, id, name: language === 'hu' ? 'Pécs' : 'Pecs' }),
      );

    register(() => {
      search.mockReset();
      lookup.mockReset();
    });

    const geocoding = await geocodingModule();
    const peer = await startControlledPeer('destroy', register);

    const { service, port } = await startTcpService(
      () =>
        NestFactory.createMicroservice(geocoding, {
          transport: Transport.TCP,
          options: { host: '127.0.0.1', port: 0 },
          logger: false,
        }),
      register,
    );

    const gatewayPort = await startGateway(
      {
        ...env,
        GEOCODING_PORT: String(port),
        GEOCODING_HOST: '127.0.0.1',
        WEATHER_PORT: String(peer.port),
        CALENDAR_PORT: String(peer.port),
        NEWS_PORT: String(peer.port),
        WEATHER_HOST: '127.0.0.1',
        CALENDAR_HOST: '127.0.0.1',
        NEWS_HOST: '127.0.0.1',
      },
      register,
    );

    const get = (path: string) =>
      requestGateway(gatewayPort, path, {
        headers: { 'x-request-id': 'geo-123', connection: 'close' },
        signal: AbortSignal.timeout(4000),
      });

    await run({ service, get, register });
  });
}

/**
 * Every test boots its own Gateway and Geocoding service, re-importing their modules. Cold loads
 * take several seconds while other workspaces run in parallel, so tests get the same budget as the
 * other transport suites' startup instead of Vitest's 5-second default.
 */
const GATEWAY_TEST_TIMEOUT_MS = 15_000;

describe('Geocoding HTTP to TCP integration', { timeout: GATEWAY_TEST_TIMEOUT_MS }, () => {
  it('looks up one location per language over TCP and caches each language separately', () =>
    withGeocoding(async ({ get }) => {
      const hungarian = await get('/api/v1/geocoding/locations/3046526?language=hu');
      const english = await get('/api/v1/geocoding/locations/3046526?language=en');
      const repeated = await get('/api/v1/geocoding/locations/3046526?language=hu');

      expect(hungarian.status).toBe(200);
      expect((await hungarian.json()).location).toMatchObject({ id: 3046526, name: 'Pécs' });
      expect((await english.json()).location).toMatchObject({ id: 3046526, name: 'Pecs' });
      expect((await repeated.json()).location).toMatchObject({ name: 'Pécs' });
      expect(lookup).toHaveBeenCalledTimes(2);
      expect(lookup).toHaveBeenCalledWith({ requestId: 'geo-123', id: 3046526, language: 'hu' });
    }));

  it.each(['hu', 'en'] as const)(
    'returns provider-independent %s search results and propagates correlation',
    async (language) =>
      withGeocoding(async ({ get }) => {
        const response = await get(
          `/api/v1/geocoding/search?query=Pecs&language=${language}&limit=3`,
        );

        expect(response.status).toBe(200);
        expect(response.headers.get('x-request-id')).toBe('geo-123');

        const body = await response.json();

        expect(body.locations).toEqual([location]);
        expect(body.freshness).toMatchObject({ isStale: false });
        expect(Object.keys(body).sort()).toEqual(['freshness', 'locations']);
        expect(search).toHaveBeenCalledWith({
          requestId: 'geo-123',
          query: 'Pecs',
          language,
          limit: 3,
        });
      }),
  );

  it('rejects invalid input and returns valid empty results', () =>
    withGeocoding(async ({ get }) => {
      const invalidResponse = await get('/api/v1/geocoding/search?query=ab&language=hu');

      expect(invalidResponse.status).toBe(400);
      expect(search).not.toHaveBeenCalled();

      search.mockResolvedValueOnce([]);

      const emptyResponse = await get('/api/v1/geocoding/search?query=Empty-search&language=en');

      expect(emptyResponse.status).toBe(200);

      const emptyBody = await emptyResponse.json();

      expect(emptyBody).toMatchObject({ locations: [], freshness: { isStale: false } });
    }));

  it.each([
    ['PROVIDER_INVALID_RESPONSE', 502],
    ['PROVIDER_UNAVAILABLE', 503],
    ['PROVIDER_TIMEOUT', 504],
    ['INTERNAL_ERROR', 500],
  ] as const)('serializes %s safely', async (reason, status) =>
    withGeocoding(async ({ get }) => {
      const failure = new GeocodingProviderFailure(reason, true);
      Object.assign(failure, { message: 'private details', payload: 'secret provider data' });
      search.mockRejectedValueOnce(failure);

      const response = await get(`/api/v1/geocoding/search?query=Failure-${reason}&language=en`);

      expect(response.status).toBe(status);

      const body = await response.json();

      expect(body).toMatchObject({ statusCode: status, code: reason, requestId: 'geo-123' });

      const serializedBody = JSON.stringify(body);

      expect(serializedBody).not.toContain('private');
      expect(serializedBody).not.toContain('secret');
    }),
  );

  it('serves fresh cached data and retains its timestamps on stale fallback', () =>
    withGeocoding(async ({ get }) => {
      const now = Date.parse('2026-01-01T00:00:00Z');
      const path = '/api/v1/geocoding/search?query=Stale-test&language=hu';
      vi.mocked(Date.now).mockReturnValue(now);

      const firstResponse = await get(path);

      expect(firstResponse.status).toBe(200);

      const originalBody = await firstResponse.json();

      const freshResponse = await get(path);

      expect(freshResponse.status).toBe(200);

      const freshBody = await freshResponse.json();

      expect(freshBody).toEqual(originalBody);
      expect(search).toHaveBeenCalledTimes(1);

      vi.mocked(Date.now).mockReturnValue(now + 1000);
      search.mockRejectedValueOnce(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true));

      const staleResponse = await get(path);

      expect(staleResponse.status).toBe(200);

      const staleBody = await staleResponse.json();

      expect(staleBody).toEqual({
        ...originalBody,
        freshness: { ...originalBody.freshness, isStale: true },
      });
    }));

  it('keeps geocoding and liveness available while other services are offline', () =>
    withGeocoding(async ({ get }) => {
      const geocodingResponse = await get('/api/v1/geocoding/search?query=Isolation&language=en');
      const healthResponse = await get('/api/health');
      const readyResponse = await get('/api/ready');
      const pingResponse = await get('/api/v1/geocoding/ping');

      expect(geocodingResponse.status).toBe(200);
      expect(healthResponse.status).toBe(200);

      const healthBody = await healthResponse.json();

      expect(healthBody).toEqual({ status: 'ok' });
      expect(readyResponse.status).toBe(503);
      expect(pingResponse.status).toBe(200);
    }));

  it('returns a gateway timeout when TCP does not answer', () =>
    withGeocoding(async ({ service, get, register }) => {
      let release: ((locations: GeocodingLocation[]) => void) | undefined;

      const pending = new Promise<GeocodingLocation[]>((resolve) => {
        release = resolve;
      });

      const consumer = vi.spyOn(service.get(GeocodingService), 'search');
      register(() => consumer.mockRestore());

      register(async () => {
        if (!release) {
          throw new Error('Missing provider release');
        }

        release([]);
        const operation = consumer.mock.results[0]?.value;
        if (operation) {
          await operation;
        }
      });

      search.mockReturnValueOnce(pending);

      const response = await get('/api/v1/geocoding/search?query=Timeout-test&language=en');

      expect(response.status).toBe(504);

      const body = await response.json();

      expect(body).toMatchObject({ code: 'SERVICE_TIMEOUT', requestId: 'geo-123' });
    }));

  it('returns a service unavailable error when TCP stops', () =>
    withGeocoding(async ({ service, get }) => {
      await service.close();

      const response = await get('/api/v1/geocoding/search?query=Offline-test&language=en');

      expect(response.status).toBe(503);

      const body = await response.json();

      expect(body).toMatchObject({
        code: 'SERVICE_UNAVAILABLE',
        requestId: 'geo-123',
      });
    }));

  it('starts a new independent service after a stopped-service scenario', async () => {
    await withGeocoding(async ({ service, get }) => {
      await service.close();
      const offlineResponse = await get(
        '/api/v1/geocoding/search?query=Stopped-isolation&language=en',
      );

      expect(offlineResponse.status).toBe(503);
    });

    await withGeocoding(async ({ get }) => {
      const recoveredResponse = await get('/api/v1/geocoding/search?query=New-service&language=en');

      expect(recoveredResponse.status).toBe(200);

      const recoveredBody = await recoveredResponse.json();

      expect(recoveredBody.locations).toEqual([location]);
      expect(search).toHaveBeenCalledTimes(1);
    });
  });
});
