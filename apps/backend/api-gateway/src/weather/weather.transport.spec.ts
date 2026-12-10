import type { Type, INestMicroservice } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  WEATHER_UNIT_PROFILES,
  type WeatherLocationRequest,
  type WeatherResponse,
  type UnitSystem,
  type WeatherUnavailableReason,
} from '@weather-news/contracts';

import {
  startTcpService,
  startControlledPeer,
  startGateway,
} from '../test-support/gateway-transport';
import { withCleanup, type Cleanup } from '../test-support/transport-lifecycle';

type WeatherServiceClass = Type<{
  getWeather: (request: WeatherLocationRequest, requestId?: string) => Promise<WeatherResponse>;
}>;

let WeatherModule: Type<unknown>;
let WEATHER_PROVIDER: symbol;
let WeatherProviderFailure: new (reason: WeatherUnavailableReason) => Error;
let WeatherService: WeatherServiceClass;
let response: WeatherResponse;
let request: WeatherLocationRequest;

async function loadWeatherSources(): Promise<void> {
  // Load sequentially: concurrent loads can evaluate a shared module twice and break DI identity.
  const app = await vi.importActual<{ AppModule: Type<unknown> }>(
    '../../../services/weather-service/src/app.module',
  );
  const weatherProvider = await vi.importActual<{
    WEATHER_PROVIDER: symbol;
    WeatherProviderFailure: new (reason: WeatherUnavailableReason) => Error;
  }>('../../../services/weather-service/src/weather/weather.provider');
  const weatherService = await vi.importActual<{ WeatherService: WeatherServiceClass }>(
    '../../../services/weather-service/src/weather/weather.service',
  );
  const fixture = await vi.importActual<{
    response: WeatherResponse;
    request: WeatherLocationRequest;
  }>('../../../services/weather-service/src/weather/weather.test-fixture');
  WeatherModule = app.AppModule;
  ({ WEATHER_PROVIDER, WeatherProviderFailure } = weatherProvider);
  WeatherService = weatherService.WeatherService;
  ({ response, request } = fixture);
}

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
  let gatewayPort: number;
  let provider: {
    getWeather: (
      request: WeatherLocationRequest & { unitSystem: UnitSystem },
    ) => Promise<WeatherResponse>;
  };
  let service: {
    getWeather: (request: WeatherLocationRequest, requestId?: string) => Promise<WeatherResponse>;
  };
  const cleanups: Cleanup[] = [];
  const register = (cleanup: Cleanup) => cleanups.push(cleanup);
  const cleanup = () =>
    withCleanup(async (add) => {
      for (const action of cleanups.splice(0)) {
        add(action);
      }
    });
  const realNow = Date.now;

  beforeAll(async () => {
    try {
      await loadWeatherSources();
      const env = {
        TCP_TIMEOUT_MS: '1000',
        WEATHER_PROVIDER_DEADLINE_MS: '500',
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
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow());
      register(() => clock.mockRestore());
      const peer = await startControlledPeer('destroy', register);
      const started = await startTcpService(
        () =>
          NestFactory.createMicroservice(WeatherModule, {
            transport: Transport.TCP,
            options: { host: '127.0.0.1', port: 0 },
            logger: false,
          }),
        register,
      );
      weather = started.service;
      provider = weather.get(WEATHER_PROVIDER);
      service = weather.get(WeatherService);
      const providerSpy = vi
        .spyOn(provider, 'getWeather')
        .mockRejectedValue(new Error('Unexpected provider request'));
      const serviceSpy = vi.spyOn(service, 'getWeather');
      register(() => {
        providerSpy.mockRestore();
        serviceSpy.mockRestore();
      });
      gatewayPort = await startGateway(
        {
          ...env,
          WEATHER_HOST: '127.0.0.1',
          WEATHER_PORT: String(started.port),
          GEOCODING_HOST: '127.0.0.1',
          GEOCODING_PORT: String(peer.port),
          CALENDAR_HOST: '127.0.0.1',
          CALENDAR_PORT: String(peer.port),
          NEWS_HOST: '127.0.0.1',
          NEWS_PORT: String(peer.port),
        },
        register,
      );
    } catch (error) {
      try {
        await cleanup();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Setup and cleanup failed', {
          cause: cleanupError,
        });
      }
      throw error;
    }
  }, 15000);

  afterAll(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(Date.now).mockImplementation(() => realNow());
    vi.mocked(provider.getWeather)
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

  it('rejects an unsupported profile before TCP', async () => {
    const callsBefore = vi.mocked(service.getWeather).mock.calls.length;
    const profile = await get('/api/v1/weather', query('Invalid-profile', 'kelvin'));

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
    vi.mocked(provider.getWeather).mockResolvedValueOnce({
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
          weather: { condition: 'rain', intensity: 'moderate', isDay: null },
          sunrise: null,
          sunset: null,
          maximumUvIndex: 1,
        },
      ],
    };

    vi.mocked(provider.getWeather).mockResolvedValueOnce({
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
    vi.mocked(provider.getWeather).mockRejectedValueOnce(failure);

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
    vi.mocked(Date.now).mockReturnValue(now);

    const first = await get('/api/v1/weather', query('Stale-fallback'));
    const original: unknown = await first.json();
    vi.mocked(Date.now).mockReturnValue(now + 900001);
    vi.mocked(provider.getWeather).mockRejectedValueOnce(
      new WeatherProviderFailure('PROVIDER_UNAVAILABLE'),
    );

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

    vi.mocked(provider.getWeather).mockReturnValueOnce(pending);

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
      await pending;
      const operation = vi.mocked(service.getWeather).mock.results[0]?.value;
      if (operation) {
        await operation;
      }
    }
  });

  it('returns a safe unavailable error when the Weather TCP service stops', async () => {
    await weather?.close();
    weather = undefined;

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
  });
});
