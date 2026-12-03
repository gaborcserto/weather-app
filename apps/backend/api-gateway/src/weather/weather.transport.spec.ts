import { createServer } from 'node:net';
import type { Type, INestMicroservice } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import {
  WEATHER_UNIT_PROFILES,
  type WeatherLocationRequest,
  type WeatherResponse,
  type UnitSystem,
  type WeatherUnavailableReason,
} from '@weather-news/contracts';

async function availablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Missing loopback address');
  }

  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );

  return address.port;
}

const { AppModule: WeatherModule } = jest.requireActual<{ AppModule: Type<unknown> }>(
  '../../../services/weather-service/src/app.module',
);
const { WEATHER_PROVIDER, WeatherProviderFailure } = jest.requireActual<{
  WEATHER_PROVIDER: symbol;
  WeatherProviderFailure: new (reason: WeatherUnavailableReason) => Error;
}>('../../../services/weather-service/src/weather/weather.provider');
const { WeatherService } = jest.requireActual<{
  WeatherService: Type<{
    getWeather: (request: WeatherLocationRequest, requestId?: string) => Promise<WeatherResponse>;
  }>;
}>('../../../services/weather-service/src/weather/weather.service');
const { response, request } = jest.requireActual<{
  response: WeatherResponse;
  request: WeatherLocationRequest;
}>('../../../services/weather-service/src/weather/weather.test-fixture');

const currentFreshness = {
  retrievedAt: '2026-01-02T00:00:00.000Z',
  staleAt: '2026-01-02T00:15:00.000Z',
  isStale: false,
};
const forecastFreshness = {
  retrievedAt: '2026-01-03T00:00:00.000Z',
  staleAt: '2026-01-03T01:00:00.000Z',
  isStale: true,
};

function query(name: string, unitSystem?: string): URLSearchParams {
  const params = new URLSearchParams({
    latitude: '47.5',
    longitude: '19',
    name,
    country: 'Hungary',
    countryCode: 'HU',
  });

  if (unitSystem !== undefined) {
    params.set('unitSystem', unitSystem);
  }

  return params;
}

describe('Weather HTTP to TCP integration', () => {
  let weather: INestMicroservice | undefined;
  let gateway: Awaited<ReturnType<typeof import('../main').bootstrap>> | undefined;
  let gatewayPort: number;
  let weatherPort: number;
  let provider: {
    getWeather: (
      request: WeatherLocationRequest & { unitSystem: UnitSystem },
    ) => Promise<WeatherResponse>;
  };
  let service: {
    getWeather: (request: WeatherLocationRequest, requestId?: string) => Promise<WeatherResponse>;
  };
  const previousEnv = { ...process.env };
  const realNow = Date.now;

  beforeAll(async () => {
    weatherPort = await availablePort();
    gatewayPort = await availablePort();

    while (gatewayPort === weatherPort) {
      gatewayPort = await availablePort();
    }

    let offlinePort = await availablePort();

    while (offlinePort === weatherPort || offlinePort === gatewayPort) {
      offlinePort = await availablePort();
    }

    process.env.TCP_TIMEOUT_MS = '1000';
    process.env.WEATHER_PROVIDER_DEADLINE_MS = '500';
    process.env.WEATHER_CACHE_TTL_MS = '900000';
    process.env.WEATHER_CACHE_RETENTION_MS = '86400000';
    process.env.GEOCODING_PORT = String(offlinePort);
    process.env.CALENDAR_PORT = String(offlinePort);
    process.env.NEWS_PORT = String(offlinePort);
    process.env.GEOCODING_HOST = '127.0.0.1';
    process.env.CALENDAR_HOST = '127.0.0.1';
    process.env.NEWS_HOST = '127.0.0.1';
    jest.spyOn(Date, 'now').mockImplementation(() => realNow());
    weather = await NestFactory.createMicroservice(WeatherModule, {
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: weatherPort },
      logger: false,
    });
    provider = weather.get(WEATHER_PROVIDER);
    service = weather.get(WeatherService);
    jest.spyOn(provider, 'getWeather').mockRejectedValue(new Error('Unexpected provider request'));
    jest.spyOn(service, 'getWeather');
    process.env.WEATHER_PORT = String(weatherPort);
    process.env.PORT = String(gatewayPort);
    process.env.HOST = '127.0.0.1';
    process.env.WEATHER_HOST = '127.0.0.1';
    await weather.listen();
    const { bootstrap } = await import('../main');
    gateway = await bootstrap();
  }, 15000);

  afterAll(async () => {
    try {
      await gateway?.close();
    } finally {
      try {
        await weather?.close();
      } finally {
        jest.restoreAllMocks();
        process.env = previousEnv;
      }
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(Date.now).mockImplementation(() => realNow());
    jest
      .mocked(provider.getWeather)
      .mockReset()
      .mockImplementation(async ({ unitSystem, ...location }) => ({
        ...response,
        unitSystem,
        units: WEATHER_UNIT_PROFILES[unitSystem],
        location: { ...location, timezone: 'Europe/Budapest' },
      }));
  });

  async function get(path: string, params: URLSearchParams): Promise<Response> {
    return fetch(`http://127.0.0.1:${gatewayPort}${path}?${params}`, {
      headers: { 'x-request-id': 'integration-123', connection: 'close' },
      signal: AbortSignal.timeout(3000),
    });
  }

  it('returns a full Weather response with default Metric and propagates the request ID over TCP', async () => {
    const result = await get('/api/v1/weather', query('Budapest'));

    expect(result.status).toBe(200);
    expect(result.headers.get('x-request-id')).toBe('integration-123');
    expect(await result.json()).toEqual(response);
    expect(provider.getWeather).toHaveBeenCalledWith({ ...request, unitSystem: 'metric' });
    expect(service.getWeather).toHaveBeenCalledWith(
      { ...request, unitSystem: 'metric' },
      'integration-123',
    );
    expect(response.units).toEqual(WEATHER_UNIT_PROFILES.metric);
  });

  it.each(['metric', 'imperial'] as const)(
    'returns compact current weather with explicit %s units',
    async (unitSystem) => {
      const name = `Current-${unitSystem}`;
      const result = await get('/api/v1/weather/current', query(name, unitSystem));

      expect(result.status).toBe(200);
      expect(await result.json()).toMatchObject({
        unitSystem,
        units: WEATHER_UNIT_PROFILES[unitSystem],
        location: { name },
        temperature: 12,
        observedAt: '2026-01-01T00:00:00.000Z',
        freshness: response.current.status === 'available' ? response.current.freshness : null,
      });
      expect(provider.getWeather).toHaveBeenCalledWith({ ...request, name, unitSystem });
      expect(service.getWeather).toHaveBeenCalledWith(
        { ...request, name, unitSystem },
        'integration-123',
      );
    },
  );

  it('returns batch current weather with Imperial units for each location', async () => {
    const locations = [
      { ...request, name: 'Batch-A' },
      { ...request, name: 'Batch-B' },
    ];
    const result = await fetch(`http://127.0.0.1:${gatewayPort}/api/v1/weather/current/batch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-request-id': 'batch-123',
        connection: 'close',
      },
      body: JSON.stringify({ locations, unitSystem: 'imperial' }),
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(200);
    expect(result.headers.get('x-request-id')).toBe('batch-123');
    expect(await result.json()).toMatchObject({
      results: locations.map(({ name }) => ({
        status: 'available',
        data: {
          unitSystem: 'imperial',
          units: WEATHER_UNIT_PROFILES.imperial,
          location: { name },
          temperature: 12,
        },
      })),
    });

    for (const location of locations) {
      expect(provider.getWeather).toHaveBeenCalledWith({ ...location, unitSystem: 'imperial' });
      expect(service.getWeather).toHaveBeenCalledWith(
        { ...location, unitSystem: 'imperial' },
        'batch-123',
      );
    }
  });

  it('rejects invalid coordinates and an unsupported profile before TCP', async () => {
    const invalidCoordinates = query('Invalid-coordinates');
    invalidCoordinates.set('latitude', '91');
    const callsBefore = jest.mocked(service.getWeather).mock.calls.length;
    const coordinates = await get('/api/v1/weather', invalidCoordinates);
    const profile = await get('/api/v1/weather', query('Invalid-profile', 'kelvin'));

    expect(coordinates.status).toBe(400);
    expect(profile.status).toBe(400);
    expect(await profile.json()).toMatchObject({
      code: 'INVALID_REQUEST',
      requestId: 'integration-123',
    });
    expect(service.getWeather).toHaveBeenCalledTimes(callsBefore);
  });

  it('preserves current data and freshness when forecast is unavailable', async () => {
    if (response.current.status !== 'available') {
      throw new Error('Expected current fixture');
    }

    const current = { ...response.current, freshness: currentFreshness };
    jest.mocked(provider.getWeather).mockResolvedValueOnce({
      ...response,
      current,
      forecast: { status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' },
    });
    const result = await get('/api/v1/weather', query('Current-only'));

    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      current,
      forecast: { status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' },
    });
  });

  it('preserves forecast data and freshness when current is unavailable', async () => {
    const forecast: WeatherResponse['forecast'] = {
      status: 'available',
      freshness: forecastFreshness,
      data: [
        {
          date: '2026-01-03',
          aggregationStart: '2026-01-02T23:00:00.000Z',
          aggregationEnd: '2026-01-03T23:00:00.000Z',
          minimumTemperature: 1,
          maximumTemperature: 8,
          precipitation: 3,
          maximumHourlyPrecipitationProbabilityPercent: 50,
          weather: { condition: 'rain', isDay: null },
          sunrise: null,
          sunset: null,
          maximumUvIndex: 1,
        },
      ],
    };
    jest.mocked(provider.getWeather).mockResolvedValueOnce({
      ...response,
      current: { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' },
      forecast,
    });
    const result = await get('/api/v1/weather', query('Forecast-only'));

    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      current: { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' },
      forecast,
    });
  });

  it.each([
    ['PROVIDER_UNAVAILABLE', 503, 'Service unavailable', true],
    ['PROVIDER_INVALID_RESPONSE', 502, 'Request failed', false],
    ['PROVIDER_TIMEOUT', 504, 'Service request timed out', true],
    ['INTERNAL_ERROR', 500, 'Request failed', false],
  ] as const)('maps %s to a safe HTTP error', async (code, status, message, retryable) => {
    const failure =
      code === 'INTERNAL_ERROR'
        ? new Error('private internal exception')
        : new WeatherProviderFailure(code);
    Object.assign(failure, {
      message: 'private internal exception',
      payload: 'raw provider payload',
      address: '127.0.0.1:12345',
    });
    jest.mocked(provider.getWeather).mockRejectedValueOnce(failure);
    const result = await get('/api/v1/weather', query(`Failure-${code}`));

    expect(result.status).toBe(status);
    expect(result.headers.get('x-request-id')).toBe('integration-123');
    expect(await result.json()).toEqual({
      statusCode: status,
      code,
      message,
      requestId: 'integration-123',
      retryable,
    });
  });

  it('retains cached measurements and retrieval time after a provider failure', async () => {
    const now = Date.parse('2026-01-01T00:01:00.000Z');
    jest.mocked(Date.now).mockReturnValue(now);
    const first = await get('/api/v1/weather', query('Stale-fallback'));
    const original: unknown = await first.json();
    jest.mocked(Date.now).mockReturnValue(now + 900001);
    jest
      .mocked(provider.getWeather)
      .mockRejectedValueOnce(new WeatherProviderFailure('PROVIDER_UNAVAILABLE'));
    const second = await get('/api/v1/weather', query('Stale-fallback'));

    expect(first.status).toBe(200);
    expect(original).toMatchObject({
      current: {
        status: 'available',
        data: { observedAt: '2026-01-01T00:00:00.000Z' },
        freshness: { retrievedAt: '2026-01-01T00:00:00.000Z', isStale: false },
      },
    });
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({
      current: {
        status: 'available',
        data: { observedAt: '2026-01-01T00:00:00.000Z', temperature: 12 },
        freshness: { retrievedAt: '2026-01-01T00:00:00.000Z', isStale: true },
      },
    });
    expect(provider.getWeather).toHaveBeenCalledTimes(2);
  });

  it('keeps Weather available while liveness is healthy and readiness detects offline services', async () => {
    const weatherResult = await get('/api/v1/weather', query('Isolation'));
    const health = await get('/api/health', new URLSearchParams());
    const ready = await get('/api/ready', new URLSearchParams());

    expect(weatherResult.status).toBe(200);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });
    expect(ready.status).toBe(503);
    expect(await ready.json()).toEqual({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service unavailable',
      requestId: 'integration-123',
      retryable: true,
    });
  });

  it('returns a safe timeout when Weather TCP does not respond', async () => {
    let release: (value: WeatherResponse) => void = () => {};
    const pending = new Promise<WeatherResponse>((resolve) => {
      release = resolve;
    });
    jest.mocked(provider.getWeather).mockReturnValueOnce(pending);

    try {
      const result = await get('/api/v1/weather', query('Nonresponsive'));

      expect(result.status).toBe(504);
      expect(result.headers.get('x-request-id')).toBe('integration-123');
      expect(await result.json()).toEqual({
        statusCode: 504,
        code: 'SERVICE_TIMEOUT',
        message: 'Service request timed out',
        requestId: 'integration-123',
        retryable: true,
      });
    } finally {
      release(response);
    }
  });

  it('returns a safe unavailable error when the Weather TCP service stops', async () => {
    await weather?.close();
    weather = undefined;

    try {
      const result = await get('/api/v1/weather', query('Offline'));

      expect(result.status).toBe(503);
      expect(result.headers.get('x-request-id')).toBe('integration-123');
      expect(await result.json()).toEqual({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Service unavailable',
        requestId: 'integration-123',
        retryable: true,
      });
    } finally {
      weather = await NestFactory.createMicroservice(WeatherModule, {
        transport: Transport.TCP,
        options: { host: '127.0.0.1', port: weatherPort },
        logger: false,
      });
      provider = weather.get(WEATHER_PROVIDER);
      service = weather.get(WeatherService);
      jest
        .spyOn(provider, 'getWeather')
        .mockRejectedValue(new Error('Unexpected provider request'));
      jest.spyOn(service, 'getWeather');
      await weather.listen();
    }
  });
});
