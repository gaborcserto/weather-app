import { afterEach, describe, expect, it, vi } from 'vitest';

import { WeatherService } from '../../weather/weather.service';
import { OpenMeteoProviderError } from './open-meteo.client';
import { fixtureClient, forecast, location } from './open-meteo.integration-fixture';
import { OpenMeteoWeatherProvider } from './open-meteo.weather-provider';

describe('WeatherService provider resilience', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('coalesces incomplete requests and applies the provider budget to repeated refreshes', async () => {
    const previous = process.env.WEATHER_PROVIDER_BUDGET_MINUTE;

    // Each refresh spends two calls: forecast and air quality.
    process.env.WEATHER_PROVIDER_BUDGET_MINUTE = '4';

    try {
      const client = fixtureClient();
      const service = new WeatherService(new OpenMeteoWeatherProvider(client));
      const fetch = vi
        .spyOn(client, 'fetchForecast')
        .mockResolvedValue({ ...forecast, daily: null });

      const [first, coalesced] = await Promise.all([
        service.getWeather(location),
        service.getWeather(location),
      ]);

      expect(first).toBe(coalesced);

      await service.getWeather(location);
      const limited = await service.getWeather(location);

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(limited.forecast).toEqual({ status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' });
    } finally {
      if (previous === undefined) {
        delete process.env.WEATHER_PROVIDER_BUDGET_MINUTE;
      } else {
        process.env.WEATHER_PROVIDER_BUDGET_MINUTE = previous;
      }
    }
  });

  it('limits concurrent incomplete requests for different locations', async () => {
    const previous = process.env.WEATHER_PROVIDER_CONCURRENCY;
    let release = () => {};

    process.env.WEATHER_PROVIDER_CONCURRENCY = '1';

    try {
      let notifyStarted = () => {};
      const client = fixtureClient();

      const started = new Promise<void>((resolve) => {
        notifyStarted = resolve;
      });

      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      const fetch = vi.spyOn(client, 'fetchForecast').mockImplementation(async () => {
        notifyStarted();
        await gate;

        return { ...forecast, daily: null };
      });

      const service = new WeatherService(new OpenMeteoWeatherProvider(client));
      const first = service.getWeather(location);
      await started;
      const second = service.getWeather({ ...location, name: 'Other' });
      await Promise.resolve();

      expect(fetch).toHaveBeenCalledTimes(1);

      release();
      const results = await Promise.all([first, second]);

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(results.map((result) => result.forecast.status)).toEqual([
        'unavailable',
        'unavailable',
      ]);
    } finally {
      release();

      if (previous === undefined) {
        delete process.env.WEATHER_PROVIDER_CONCURRENCY;
      } else {
        process.env.WEATHER_PROVIDER_CONCURRENCY = previous;
      }
    }
  });

  it('honors provider cooldown after an incomplete response', async () => {
    vi.useFakeTimers();
    const client = fixtureClient();
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));

    const fetch = vi
      .spyOn(client, 'fetchForecast')
      .mockResolvedValueOnce({ ...forecast, daily: null })
      .mockRejectedValueOnce(new OpenMeteoProviderError('HTTP_ERROR', 'limited', 429, 60_000))
      .mockResolvedValue(forecast);

    await service.getWeather(location);
    await service.getWeather(location);
    await service.getWeather(location);

    expect(fetch).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(service.getWeather(location)).resolves.toMatchObject({
      forecast: { status: 'available' },
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['NETWORK_ERROR', 'PROVIDER_UNAVAILABLE'],
    ['TIMEOUT', 'PROVIDER_TIMEOUT'],
    ['INVALID_RESPONSE', 'PROVIDER_INVALID_RESPONSE'],
  ] as const)('normalizes %s failures as %s', async (code, reason) => {
    vi.useFakeTimers();
    const provider = fixtureClient();
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));

    vi.spyOn(provider, 'fetchForecast').mockRejectedValue(
      new OpenMeteoProviderError(code, 'private detail'),
    );

    const result = expect(service.getWeather(location, 'trace-1')).rejects.toMatchObject({
      reason,
    });

    await vi.advanceTimersByTimeAsync(5_000);
    await result;
  });

  it('coalesces same-location concurrent requests and serves the populated cache', async () => {
    const provider = fixtureClient();
    vi.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const [first, coalesced] = await Promise.all([
      service.getWeather(location),
      service.getWeather(location),
    ]);
    const cached = await service.getWeather(location);

    expect(provider.fetchForecast).toHaveBeenCalledTimes(1);
    expect(first).toBe(coalesced);
    expect(cached).toBe(first);
    expect(cached.current).toMatchObject({
      status: 'available',
      data: { observedAt: new Date(1_774_744_200_000).toISOString() },
    });
    expect(cached.current).toEqual(first.current);
  });

  it('keeps different locations independent and recovers after a provider failure', async () => {
    const provider = fixtureClient();
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));

    vi.spyOn(provider, 'fetchForecast')
      .mockRejectedValueOnce(new Error('failure'))
      .mockResolvedValue(forecast);

    await expect(service.getWeather(location)).rejects.toMatchObject({ reason: 'INTERNAL_ERROR' });

    const [first, second] = await Promise.all([
      service.getWeather(location),
      service.getWeather({ ...location, name: 'Other' }),
    ]);

    expect(provider.fetchForecast).toHaveBeenCalledTimes(3);
    expect(first).not.toBe(second);
  });

  it('serves fresh cached locations during a provider cooldown and resumes afterward', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = fixtureClient();
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const fetch = vi.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const other = { ...location, name: 'Other' };
    const cached = await service.getWeather(location);

    fetch.mockRejectedValueOnce(new OpenMeteoProviderError('HTTP_ERROR', 'limited', 429, 60_000));

    await expect(service.getWeather(other)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    await expect(service.getWeather(location)).resolves.toBe(cached);
    await expect(service.getWeather(other)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    expect(fetch).toHaveBeenCalledTimes(2);

    vi.setSystemTime(new Date('2026-03-28T12:01:00Z'));
    fetch.mockResolvedValue(forecast);

    await expect(service.getWeather(other)).resolves.toMatchObject({ current: expect.any(Object) });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('retries a transient server failure once and does not retry a permanent response', async () => {
    vi.useFakeTimers();
    const provider = fixtureClient();
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const fetch = vi
      .spyOn(provider, 'fetchForecast')
      .mockRejectedValueOnce(new OpenMeteoProviderError('HTTP_ERROR', 'server', 503))
      .mockResolvedValue(forecast);
    const request = service.getWeather(location);

    await vi.advanceTimersByTimeAsync(1_000);

    await expect(request).resolves.toMatchObject({ current: expect.any(Object) });
    expect(fetch).toHaveBeenCalledTimes(2);

    fetch.mockRejectedValue(new OpenMeteoProviderError('HTTP_ERROR', 'bad request', 400));

    await expect(service.getWeather({ ...location, name: 'Other' })).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
