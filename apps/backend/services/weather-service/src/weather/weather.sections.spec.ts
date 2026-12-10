import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WeatherResponse } from '@weather-news/contracts';

import type { WeatherProvider } from './weather.provider';
import { WeatherService } from './weather.service';
import { request, response } from './weather.test-fixture';

const unavailable = { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' } as const;

describe('WeatherService section cache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('retains failed sections without extending their life and recovers them', async () => {
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce(response)
      .mockResolvedValueOnce({ ...response, forecast: unavailable })
      .mockResolvedValueOnce({ ...response, forecast: unavailable })
      .mockResolvedValueOnce({ ...response, forecast: unavailable })
      .mockResolvedValueOnce(response);
    const provider: WeatherProvider = { getWeather };
    const service = new WeatherService(provider);

    expect(await service.getWeather(request)).toEqual(response);

    vi.setSystemTime(new Date('2026-01-01T00:15:00Z'));
    const partial = await service.getWeather(request);
    expect(partial.forecast).toEqual({
      ...response.forecast,
      freshness: {
        retrievedAt: '2026-01-01T00:00:00.000Z',
        staleAt: '2026-01-01T00:15:00.000Z',
        isStale: true,
      },
    });

    vi.setSystemTime(new Date('2026-01-01T23:59:00Z'));

    expect((await service.getWeather(request)).forecast.status).toBe('available');

    vi.setSystemTime(new Date('2026-01-02T00:00:00Z'));

    expect((await service.getWeather(request)).forecast).toEqual(unavailable);
    expect((await service.getWeather(request)).forecast).toEqual(response.forecast);
    expect(getWeather).toHaveBeenCalledTimes(5);
  });

  it('returns a partial result without cache and retries until the section recovers', async () => {
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce({ ...response, current: unavailable })
      .mockResolvedValueOnce(response);
    const service = new WeatherService({ getWeather });

    expect((await service.getWeather(request)).current).toEqual(unavailable);
    expect((await service.getWeather(request)).current).toEqual(response.current);
    expect(getWeather).toHaveBeenCalledTimes(2);
  });

  it('retains each eligible section when both fail and expires current independently', async () => {
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce(response)
      .mockResolvedValue({ ...response, current: unavailable, forecast: unavailable });

    const service = new WeatherService({ getWeather });

    await service.getWeather(request);
    vi.setSystemTime(new Date('2026-01-01T00:15:00Z'));
    const stale = await service.getWeather(request);

    expect(stale.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

    vi.setSystemTime(new Date('2026-01-01T06:00:00Z'));
    const partial = await service.getWeather(request);
    expect(partial.current).toEqual(unavailable);
    expect(partial.forecast.status).toBe('available');
  });

  it('updates forecast without extending an unsuccessful current section', async () => {
    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce(response)
      .mockResolvedValue({ ...response, current: unavailable });

    const service = new WeatherService({ getWeather });

    await service.getWeather(request);

    vi.setSystemTime(new Date('2026-01-01T00:15:00Z'));
    const first = await service.getWeather(request);
    expect(first.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(first.forecast).toEqual(response.forecast);

    vi.setSystemTime(new Date('2026-01-01T06:00:00Z'));
    const expired = await service.getWeather(request);
    expect(expired.current).toEqual(unavailable);
    expect(expired.forecast).toEqual(response.forecast);
  });

  it('preserves the original timestamp of a failed section when the other refreshes', async () => {
    if (response.current.status !== 'available') {
      throw new Error('Expected available current weather');
    }

    const refreshed = {
      ...response,
      current: {
        ...response.current,
        freshness: {
          retrievedAt: '2026-01-01T00:15:00.000Z',
          staleAt: '2026-01-01T00:30:00.000Z',
          isStale: false,
        },
      },
      forecast: unavailable,
    };

    const getWeather = vi
      .fn<(input: typeof request) => Promise<WeatherResponse>>()
      .mockResolvedValueOnce(response)
      .mockResolvedValueOnce(refreshed);
    const service = new WeatherService({ getWeather });

    await service.getWeather(request);
    vi.setSystemTime(new Date('2026-01-01T00:15:00Z'));

    const result = await service.getWeather(request);

    expect(result.current).toEqual(refreshed.current);
    expect(result.forecast).toMatchObject({
      freshness: {
        retrievedAt: '2026-01-01T00:00:00.000Z',
        staleAt: '2026-01-01T00:15:00.000Z',
        isStale: true,
      },
    });
  });
});
