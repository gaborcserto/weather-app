import { BadRequestException } from '@nestjs/common';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import type { Request } from 'express';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  WEATHER_UNIT_PROFILES,
  type CurrentWeatherSummary,
  type WeatherBatchResponse,
  type WeatherResponse,
} from '@weather-news/contracts';

import { WeatherController } from './weather.controller';

const request = { requestId: 'trace-1' } as Request & { requestId: string };

const location = {
  latitude: 47.5,
  longitude: 19,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
};

const query = { ...location, latitude: '47.5', longitude: '19' };
const context = { ...location, timezone: 'Europe/Budapest' };
const freshness = {
  retrievedAt: '2026-01-01T00:00:00.000Z',
  staleAt: '2026-01-01T00:15:00.000Z',
  isStale: false,
};
const forecast: WeatherResponse = {
  unitSystem: 'metric',
  units: WEATHER_UNIT_PROFILES.metric,
  location: context,
  current: { status: 'unavailable', reason: 'NO_DATA' },
  forecast: { status: 'unavailable', reason: 'NO_DATA' },
  precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
  airQuality: { status: 'unavailable', reason: 'NO_DATA' },
};
const current: CurrentWeatherSummary = {
  unitSystem: 'metric',
  units: WEATHER_UNIT_PROFILES.metric,
  location: context,
  temperature: 12,
  weather: { condition: 'clear', intensity: null, isDay: true },
  observedAt: '2026-01-01T00:00:00.000Z',
  freshness,
};

describe('WeatherController', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['NO_DATA', 404],
    ['PROVIDER_UNAVAILABLE', 503],
    ['PROVIDER_TIMEOUT', 504],
    ['PROVIDER_INVALID_RESPONSE', 502],
    ['INTERNAL_ERROR', 500],
  ])('maps normalized %s to HTTP %i', async (code, status) => {
    const client = ClientProxyFactory.create({ transport: Transport.TCP });
    vi.spyOn(client, 'send').mockReturnValue(throwError(() => ({ code })));
    const controller = new WeatherController(client);

    await expect(controller.forecast(query, request)).rejects.toMatchObject({
      status,
      response: { code },
    });
  });

  it.each(['UNKNOWN', 'SERVICE_TIMEOUT', 'constructor', '__proto__'])(
    'does not trust downstream error code %s',
    async (code) => {
      const client = ClientProxyFactory.create({ transport: Transport.TCP });
      vi.spyOn(client, 'send').mockReturnValue(throwError(() => ({ code })));
      const controller = new WeatherController(client);

      await expect(controller.forecast(query, request)).rejects.toMatchObject({
        status: 503,
        response: { code: 'SERVICE_UNAVAILABLE' },
      });
    },
  );

  it('validates and forwards forecast and current queries with correlation', async () => {
    const client = ClientProxyFactory.create({ transport: Transport.TCP });
    const send = vi
      .spyOn(client, 'send')
      .mockReturnValueOnce(of(forecast))
      .mockReturnValueOnce(of(current));
    const controller = new WeatherController(client);

    await expect(controller.forecast(query, request)).resolves.toEqual(forecast);

    await controller.current(query, request);

    expect(send).toHaveBeenNthCalledWith(1, 'weather.forecast', {
      requestId: 'trace-1',
      location: { ...location, unitSystem: 'metric' },
    });
    expect(send).toHaveBeenNthCalledWith(2, 'weather.current', {
      requestId: 'trace-1',
      location: { ...location, unitSystem: 'metric' },
    });
  });

  it('rejects invalid coordinates, fields and batch sizes before TCP', () => {
    const client = ClientProxyFactory.create({ transport: Transport.TCP });
    const send = vi.spyOn(client, 'send');
    const controller = new WeatherController(client);

    expect(() => controller.forecast({ ...query, latitude: '91' }, request)).toThrow(
      BadRequestException,
    );
    expect(() => controller.current({ ...query, extra: 'x' }, request)).toThrow(
      BadRequestException,
    );
    expect(() => controller.batch({ locations: [] }, request)).toThrow(BadRequestException);
    expect(() => controller.forecast({ ...query, unitSystem: 'other' }, request)).toThrow(
      BadRequestException,
    );
    expect(() => controller.batch({ locations: Array(11).fill(location) }, request)).toThrow(
      BadRequestException,
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('forwards an imperial preference for single and batch requests', async () => {
    const client = ClientProxyFactory.create({ transport: Transport.TCP });
    const imperial = {
      ...current,
      unitSystem: 'imperial' as const,
      units: WEATHER_UNIT_PROFILES.imperial,
    };
    const batch: WeatherBatchResponse = { results: [{ status: 'available', data: imperial }] };
    const send = vi
      .spyOn(client, 'send')
      .mockReturnValueOnce(of(imperial))
      .mockReturnValueOnce(of(batch));
    const controller = new WeatherController(client);
    await controller.current({ ...query, unitSystem: 'imperial' }, request);
    await controller.batch({ unitSystem: 'imperial', locations: [location] }, request);

    expect(send).toHaveBeenNthCalledWith(1, 'weather.current', {
      requestId: 'trace-1',
      location: { ...location, unitSystem: 'imperial' },
    });
    expect(send).toHaveBeenNthCalledWith(2, 'weather.current.batch', {
      requestId: 'trace-1',
      locations: [{ ...location, unitSystem: 'imperial' }],
    });
  });

  it('preserves ordered partial batch results', async () => {
    const result: WeatherBatchResponse = {
      results: [
        { status: 'available', data: current },
        { status: 'unavailable', reason: 'NO_DATA' },
      ],
    };

    const client = ClientProxyFactory.create({ transport: Transport.TCP });
    const send = vi.spyOn(client, 'send').mockReturnValue(of(result));
    const controller = new WeatherController(client);

    await expect(controller.batch({ locations: [location, location] }, request)).resolves.toEqual(
      result,
    );
    expect(send).toHaveBeenCalledWith('weather.current.batch', {
      requestId: 'trace-1',
      locations: [
        { ...location, unitSystem: 'metric' },
        { ...location, unitSystem: 'metric' },
      ],
    });
  });

  it('maps service errors and timeouts without exposing details', async () => {
    vi.useFakeTimers();

    try {
      const client = ClientProxyFactory.create({ transport: Transport.TCP });
      vi.spyOn(client, 'send')
        .mockReturnValueOnce(throwError(() => new Error('secret')))
        .mockReturnValueOnce(NEVER);
      const controller = new WeatherController(client);

      await expect(controller.forecast(query, request)).rejects.toMatchObject({
        status: 503,
        response: { code: 'SERVICE_UNAVAILABLE' },
      });

      const timed = expect(controller.forecast(query, request)).rejects.toMatchObject({
        status: 504,
        response: { code: 'SERVICE_TIMEOUT' },
      });

      await vi.advanceTimersByTimeAsync(3000);
      await timed;
    } finally {
      vi.useRealTimers();
    }
  });
});
