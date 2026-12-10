import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WEATHER_UNIT_PROFILES, type WeatherResponse } from '@weather-news/contracts';

import { WEATHER_PROVIDER, WeatherProviderFailure, type WeatherProvider } from './weather.provider';
import { WeatherService } from './weather.service';
import { request, response } from './weather.test-fixture';

describe('WeatherService provider boundary', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces and caches within a unit system but isolates metric from imperial', async () => {
    let release = (_value: WeatherResponse) => {};

    const pending = new Promise<WeatherResponse>((resolve) => {
      release = resolve;
    });

    const imperial = {
      ...response,
      unitSystem: 'imperial' as const,
      units: WEATHER_UNIT_PROFILES.imperial,
    };

    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(imperial);
    const service = new WeatherService({ getWeather });
    const metric = service.getWeather(request);
    const explicit = service.getWeather({ ...request, unitSystem: 'metric' });
    const other = service.getWeather({ ...request, unitSystem: 'imperial' });

    expect(getWeather).toHaveBeenCalledTimes(2);

    release(response);
    const [first, shared, separate] = await Promise.all([metric, explicit, other]);

    expect(shared).toBe(first);
    expect(separate).toBe(imperial);
    expect(await service.getWeather(request)).toBe(first);
    expect(await service.getWeather({ ...request, unitSystem: 'imperial' })).toBe(separate);
    expect(getWeather).toHaveBeenCalledTimes(2);
  });

  it('does not use a metric cache entry as imperial stale fallback', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce(response)
      .mockRejectedValue(new WeatherProviderFailure('PROVIDER_UNAVAILABLE'));
    const service = new WeatherService({ getWeather });
    await service.getWeather(request);
    vi.setSystemTime(new Date('2026-01-01T00:15:00Z'));

    await expect(service.getWeather({ ...request, unitSystem: 'imperial' })).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    expect(getWeather).toHaveBeenCalledTimes(2);
  });

  it('coalesces concurrent requests and preserves cache identity', async () => {
    let release = (_value: WeatherResponse) => {};

    const pending = new Promise<WeatherResponse>((resolve) => {
      release = resolve;
    });

    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockReturnValue(pending);
    const service = new WeatherService({ getWeather });
    const first = service.getWeather(request);
    const second = service.getWeather(request);

    expect(getWeather).toHaveBeenCalledTimes(1);

    release(response);
    const [result, shared] = await Promise.all([first, second]);

    expect(shared).toBe(result);
    expect(await service.getWeather(request)).toBe(result);
    expect(getWeather).toHaveBeenCalledTimes(1);
    expect(getWeather).toHaveBeenCalledWith({ ...request, unitSystem: 'metric' });
  });

  it('keeps location cache entries independent', async () => {
    const other = { ...request, name: 'Other' };
    const otherResponse = { ...response, location: { ...response.location, name: 'Other' } };
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce(response)
      .mockResolvedValueOnce(otherResponse);
    const service = new WeatherService({ getWeather });
    const first = await service.getWeather(request);
    const second = await service.getWeather(other);

    expect(first).toBe(response);
    expect(second).toBe(otherResponse);
    expect(await service.getWeather(request)).toBe(first);
    expect(await service.getWeather(other)).toBe(second);
    expect(getWeather).toHaveBeenCalledTimes(2);
    expect(getWeather).toHaveBeenNthCalledWith(1, { ...request, unitSystem: 'metric' });
    expect(getWeather).toHaveBeenNthCalledWith(2, { ...other, unitSystem: 'metric' });
  });

  it('recovers after a provider failure without caching the failure', async () => {
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockRejectedValueOnce(new WeatherProviderFailure('PROVIDER_UNAVAILABLE'))
      .mockResolvedValue(response);
    const service = new WeatherService({ getWeather });

    await expect(service.getWeather(request)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    await expect(service.getWeather(request)).resolves.toBe(response);
    expect(getWeather).toHaveBeenCalledTimes(2);
  });

  it('recovers immediately at the six-hour stale-current boundary', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    const recovered = {
      ...response,
      current:
        response.current.status === 'available'
          ? {
              ...response.current,
              freshness: {
                retrievedAt: '2026-01-01T06:00:00.000Z',
                staleAt: '2026-01-01T06:15:00.000Z',
                isStale: false,
              },
            }
          : response.current,
    };

    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce(response)
      .mockRejectedValueOnce(new WeatherProviderFailure('PROVIDER_UNAVAILABLE'))
      .mockResolvedValueOnce(recovered);
    const service = new WeatherService({ getWeather });
    await service.getWeather(request);
    vi.setSystemTime(new Date('2026-01-01T06:00:00Z'));
    const stale = await service.getWeather(request);

    expect(stale.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' });
    expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

    const result = await service.getWeather(request);

    expect(result.current).toEqual(recovered.current);
    expect(result.current).toMatchObject({
      status: 'available',
      freshness: { retrievedAt: '2026-01-01T06:00:00.000Z', isStale: false },
    });
    expect(getWeather).toHaveBeenCalledTimes(3);
  });

  it('injects an independent provider without registering a concrete integration', async () => {
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValue(response);
    const provider: WeatherProvider = { getWeather };
    @Module({ providers: [WeatherService, { provide: WEATHER_PROVIDER, useValue: provider }] })
    class TestModule {}
    const context = await NestFactory.createApplicationContext(TestModule, { logger: false });
    try {
      await expect(context.get(WeatherService).getWeather(request)).resolves.toBe(response);
      expect(getWeather).toHaveBeenCalledWith({ ...request, unitSystem: 'metric' });
    } finally {
      await context.close();
    }
  });
});
