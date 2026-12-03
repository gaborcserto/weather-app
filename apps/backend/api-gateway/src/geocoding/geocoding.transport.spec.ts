import { createServer } from 'node:net';
import { Module, type INestMicroservice, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import type {
  GeocodingLocation,
  GeocodingSearchRequest,
  GeocodingUnavailableReason,
} from '@weather-news/contracts';

const { GeocodingController } = jest.requireActual<{ GeocodingController: Type<unknown> }>(
  '../../../services/geocoding-service/src/geocoding/geocoding.controller',
);
const { GeocodingService } = jest.requireActual<{ GeocodingService: Type<unknown> }>(
  '../../../services/geocoding-service/src/geocoding/geocoding.service',
);
const { AppController } = jest.requireActual<{ AppController: Type<unknown> }>(
  '../../../services/geocoding-service/src/app.module',
);
const { GEOCODING_PROVIDER, GeocodingProviderFailure } = jest.requireActual<{
  GEOCODING_PROVIDER: symbol;
  GeocodingProviderFailure: new (reason: GeocodingUnavailableReason, recoverable: boolean) => Error;
}>('../../../services/geocoding-service/src/geocoding/geocoding.provider');

const search = jest.fn<Promise<GeocodingLocation[]>, [GeocodingSearchRequest]>();
const location: GeocodingLocation = {
  name: 'Pecs',
  latitude: 46,
  longitude: 18,
  country: 'Hungary',
  countryCode: 'HU',
  timezone: 'Europe/Budapest',
  administrativeAreas: ['Baranya'],
};

@Module({
  controllers: [AppController, GeocodingController],
  providers: [GeocodingService, { provide: GEOCODING_PROVIDER, useValue: { search } }],
})
class TestGeocodingModule {}

async function availablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing loopback address');
    }

    return address.port;
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

describe('Geocoding HTTP to TCP integration', () => {
  let service: INestMicroservice | undefined;
  let gateway: Awaited<ReturnType<typeof import('../main').bootstrap>> | undefined;
  let gatewayPort: number;
  let servicePort: number;
  const previousEnv = { ...process.env };
  const realNow = Date.now;

  beforeAll(async () => {
    const ports = new Set<number>();

    while (ports.size < 3) {
      ports.add(await availablePort());
    }

    const [tcpPort, httpPort, offlinePort] = [...ports];

    if (!tcpPort || !httpPort || !offlinePort) {
      throw new Error('Missing ports');
    }

    servicePort = tcpPort;
    gatewayPort = httpPort;
    Object.assign(process.env, {
      TCP_TIMEOUT_MS: '1000',
      GEOCODING_PROVIDER_DEADLINE_MS: '500',
      GEOCODING_CACHE_TTL_MS: '1000',
      GEOCODING_CACHE_RETENTION_MS: '60000',
      GEOCODING_PORT: String(servicePort),
      PORT: String(gatewayPort),
      HOST: '127.0.0.1',
      GEOCODING_HOST: '127.0.0.1',
      WEATHER_PORT: String(offlinePort),
      CALENDAR_PORT: String(offlinePort),
      NEWS_PORT: String(offlinePort),
      WEATHER_HOST: '127.0.0.1',
      CALENDAR_HOST: '127.0.0.1',
      NEWS_HOST: '127.0.0.1',
    });
    jest.spyOn(Date, 'now').mockImplementation(() => realNow());
    service = await NestFactory.createMicroservice(TestGeocodingModule, {
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: servicePort },
      logger: false,
    });
    await service.listen();
    const { bootstrap } = await import('../main');
    gateway = await bootstrap();
  }, 15000);

  afterAll(async () => {
    try {
      await gateway?.close();
    } finally {
      try {
        await service?.close();
      } finally {
        jest.restoreAllMocks();
        process.env = previousEnv;
      }
    }
  });

  beforeEach(() => {
    search.mockReset().mockResolvedValue([location]);
    jest.mocked(Date.now).mockImplementation(() => realNow());
  });

  function get(path: string): Promise<Response> {
    return fetch(`http://127.0.0.1:${gatewayPort}${path}`, {
      headers: { 'x-request-id': 'geo-123', connection: 'close' },
      signal: AbortSignal.timeout(4000),
    });
  }

  it.each(['hu', 'en'] as const)(
    'returns provider-independent %s search results and propagates correlation',
    async (language) => {
      const result = await get(`/api/v1/geocoding/search?query=Pecs&language=${language}&limit=3`);
      expect(result.status).toBe(200);
      expect(result.headers.get('x-request-id')).toBe('geo-123');
      const body = await result.json();
      expect(body.locations).toEqual([location]);
      expect(body.freshness).toMatchObject({ isStale: false });
      expect(Object.keys(body).sort()).toEqual(['freshness', 'locations']);
      expect(search).toHaveBeenCalledWith({
        requestId: 'geo-123',
        query: 'Pecs',
        language,
        limit: 3,
      });
    },
  );

  it('rejects invalid input and returns valid empty results', async () => {
    const invalid = await get('/api/v1/geocoding/search?query=ab&language=hu');
    expect(invalid.status).toBe(400);
    expect(search).not.toHaveBeenCalled();
    search.mockResolvedValueOnce([]);
    const empty = await get('/api/v1/geocoding/search?query=Empty-search&language=en');
    expect(empty.status).toBe(200);
    expect(await empty.json()).toMatchObject({ locations: [], freshness: { isStale: false } });
  });

  it.each([
    ['PROVIDER_INVALID_RESPONSE', 502],
    ['PROVIDER_UNAVAILABLE', 503],
    ['PROVIDER_TIMEOUT', 504],
    ['INTERNAL_ERROR', 500],
  ] as const)('serializes %s safely', async (reason, status) => {
    const failure = new GeocodingProviderFailure(reason, true);
    Object.assign(failure, { message: 'private details', payload: 'secret provider data' });
    search.mockRejectedValueOnce(failure);
    const result = await get(`/api/v1/geocoding/search?query=Failure-${reason}&language=en`);
    const body = await result.json();
    expect(result.status).toBe(status);
    expect(body).toMatchObject({ statusCode: status, code: reason, requestId: 'geo-123' });
    expect(JSON.stringify(body)).not.toContain('private');
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('serves fresh cached data and retains its timestamps on stale fallback', async () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    jest.mocked(Date.now).mockReturnValue(now);
    const first = await get('/api/v1/geocoding/search?query=Stale-test&language=hu');
    const original = await first.json();
    const fresh = await get('/api/v1/geocoding/search?query=Stale-test&language=hu');
    expect(await fresh.json()).toEqual(original);
    expect(search).toHaveBeenCalledTimes(1);
    jest.mocked(Date.now).mockReturnValue(now + 1000);
    search.mockRejectedValueOnce(new GeocodingProviderFailure('PROVIDER_UNAVAILABLE', true));
    const stale = await get('/api/v1/geocoding/search?query=Stale-test&language=hu');
    expect(await stale.json()).toEqual({
      ...original,
      freshness: { ...original.freshness, isStale: true },
    });
  });

  it('keeps geocoding and liveness available while other services are offline', async () => {
    expect((await get('/api/v1/geocoding/search?query=Isolation&language=en')).status).toBe(200);
    expect(await (await get('/api/health')).json()).toEqual({ status: 'ok' });
    expect((await get('/api/ready')).status).toBe(503);
    expect((await get('/api/v1/geocoding/ping')).status).toBe(200);
  });

  it('returns a gateway timeout when TCP does not answer', async () => {
    let release: (value: GeocodingLocation[]) => void = () => {};
    search.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    try {
      const result = await get('/api/v1/geocoding/search?query=Timeout-test&language=en');
      expect(result.status).toBe(504);
      expect(await result.json()).toMatchObject({ code: 'SERVICE_TIMEOUT', requestId: 'geo-123' });
    } finally {
      release([]);
    }
  });

  it('returns a service unavailable error when TCP stops', async () => {
    await service?.close();
    service = undefined;
    const result = await get('/api/v1/geocoding/search?query=Offline-test&language=en');
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'geo-123',
    });
  });
});
