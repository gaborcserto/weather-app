import { NestFactory } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../../app.module';
import { WeatherController } from '../../weather/weather.controller';
import { WEATHER_PROVIDER } from '../../weather/weather.provider';
import { WeatherService } from '../../weather/weather.service';
import { OpenMeteoProviderError } from './open-meteo.client';
import { fixtureClient, forecast, location } from './open-meteo.integration-fixture';
import { OpenMeteoWeatherProvider } from './open-meteo.weather-provider';

describe('WeatherService provider integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('serves forecast sections when only the air quality request fails', async () => {
    vi.useFakeTimers();
    const client = fixtureClient();
    vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const airQuality = vi
      .spyOn(client, 'fetchAirQuality')
      .mockRejectedValue(new OpenMeteoProviderError('TIMEOUT', 'private detail'));
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const request = service.getWeather(location);

    await vi.advanceTimersByTimeAsync(5_000);

    await expect(request).resolves.toMatchObject({
      current: { status: 'available' },
      forecast: { status: 'available' },
      airQuality: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    });
    expect(airQuality).toHaveBeenCalledWith(
      location.latitude,
      location.longitude,
      expect.anything(),
    );
  });

  it('includes normalized air quality with the forecast sections', async () => {
    const client = fixtureClient();
    vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));

    await expect(service.getWeather(location)).resolves.toMatchObject({
      airQuality: { status: 'available', data: { europeanAqi: 46, pm2_5: 24.7 } },
      current: { status: 'available', data: { uvIndex: 1.5 } },
    });
  });

  it('retains the stale forecast after invalid offset metadata and recovers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = fixtureClient();
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, utc_offset_seconds: 'invalid' });
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const stale = await service.getWeather(location);
    expect(stale.forecast).toMatchObject({
      status: 'available',
      freshness: { isStale: true, retrievedAt: '2026-03-28T12:00:00.000Z' },
    });
    expect(stale.current).toMatchObject({ status: 'available', freshness: { isStale: false } });

    if (original.forecast.status !== 'available' || stale.forecast.status !== 'available') {
      throw new Error('Expected available forecast');
    }

    expect(stale.forecast.data).toEqual(original.forecast.data);

    fetch.mockResolvedValue(forecast);

    const recovered = await service.getWeather(location);
    expect(recovered.forecast).toMatchObject({
      status: 'available',
      freshness: { isStale: false },
    });
  });

  it('retains stale current on invalid precipitation interval and recovers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = fixtureClient();
    const valid = {
      ...forecast,
      current_units: { ...forecast.current_units, precipitation: 'mm', interval: 'seconds' },
      current: { ...forecast.current, precipitation: 0, interval: 900 },
    };
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(valid);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...valid, current: { ...valid.current, interval: 0 } });
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const stale = await service.getWeather(location);
    expect(stale.current).toMatchObject({
      status: 'available',
      data: { precipitation: 0, precipitationIntervalSeconds: 900 },
      freshness: { isStale: true, retrievedAt: '2026-03-28T12:00:00.000Z' },
    });
    expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: false } });
    expect(stale.current.status).toBe(original.current.status);

    fetch.mockResolvedValue({ ...valid, current: { ...valid.current, interval: 3600 } });

    const recovered = await service.getWeather(location);
    expect(recovered.current).toMatchObject({
      status: 'available',
      data: { precipitationIntervalSeconds: 3600 },
      freshness: { isStale: false, retrievedAt: '2026-03-28T12:15:00.000Z' },
    });
  });

  it('passes imperial preference to the client and returns converted values', async () => {
    const client = fixtureClient();
    const imperial = {
      ...forecast,
      current: { ...forecast.current, temperature_2m: 68, pressure_msl: 1013.25 },
      hourly: { ...forecast.hourly, visibility: [5280] },
      current_units: {
        ...forecast.current_units,
        temperature_2m: '°F',
        apparent_temperature: '°F',
        wind_speed_10m: 'mp/h',
        wind_gusts_10m: 'mp/h',
        precipitation: 'inch',
      },
      hourly_units: { visibility: 'ft', dew_point_2m: '°F' },
      daily_units: {
        ...forecast.daily_units,
        temperature_2m_min: '°F',
        temperature_2m_max: '°F',
        precipitation_sum: 'inch',
      },
    };
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(imperial);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const result = await service.getWeather({ ...location, unitSystem: 'imperial' });

    expect(fetch).toHaveBeenCalledWith(
      location.latitude,
      location.longitude,
      expect.any(AbortSignal),
      'imperial',
    );
    expect(result).toMatchObject({
      unitSystem: 'imperial',
      units: { temperature: 'fahrenheit' },
      current: { status: 'available', data: { temperature: 68, visibility: 1 } },
      forecast: { status: 'available' },
    });

    if (result.current.status !== 'available') {
      throw new Error('Expected current');
    }

    expect(result.current.data.pressure).toBeCloseTo(29.9213, 3);

    const controller = new WeatherController(service);
    const requested = { ...location, unitSystem: 'imperial' as const };

    const summary = await controller.current({ requestId: 'id', location: requested });
    expect(summary).toMatchObject({
      unitSystem: 'imperial',
      units: { temperature: 'fahrenheit' },
      temperature: 68,
    });

    const batch = await controller.batch({ requestId: 'id', locations: [requested] });
    expect(batch.results).toEqual([{ status: 'available', data: summary }]);
  });

  it('uses stale current data when hourly timestamps are invalid', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = fixtureClient();
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, hourly: { ...forecast.hourly, time: ['invalid'] } });
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const result = await service.getWeather(location);
    expect(result.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(result.forecast).toMatchObject({ status: 'available', freshness: { isStale: false } });

    if (original.current.status !== 'available' || result.current.status !== 'available') {
      throw new Error('Expected available current weather');
    }

    expect(result.current.data).toEqual(original.current.data);
  });

  it('uses stale current data when current unit metadata is invalid and recovers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = fixtureClient();
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({
      ...forecast,
      current_units: { ...forecast.current_units, temperature_2m: '°F' },
    });
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const stale = await service.getWeather(location);
    expect(stale.current).toMatchObject({
      status: 'available',
      freshness: { retrievedAt: '2026-03-28T12:00:00.000Z', isStale: true },
    });
    expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: false } });
    expect(original.current.status).toBe('available');

    fetch.mockResolvedValue(forecast);

    const recovered = await service.getWeather(location);
    expect(recovered.current).toMatchObject({
      status: 'available',
      freshness: { retrievedAt: '2026-03-28T12:15:00.000Z', isStale: false },
    });
  });

  it('retains independently stale sections after invalid shared metadata and recovers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));

    const fetch = vi
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ ...forecast, latitude: 47.75 })));
    const service = new WeatherService(new OpenMeteoWeatherProvider(fixtureClient()));

    const original = await service.getWeather(location);
    expect(original.location.latitude).toBe(location.latitude);

    fetch.mockImplementation(
      async () => new Response(JSON.stringify({ ...forecast, latitude: 100 })),
    );
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const stale = await service.getWeather(location);
    expect(stale.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

    vi.setSystemTime(new Date('2026-03-28T18:00:00Z'));

    const partial = await service.getWeather(location);
    expect(partial.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(partial.forecast.status).toBe('available');

    vi.setSystemTime(new Date('2026-03-29T12:00:00Z'));

    await expect(service.getWeather(location)).rejects.toMatchObject({
      reason: 'PROVIDER_INVALID_RESPONSE',
    });

    fetch.mockImplementation(async () => new Response(JSON.stringify(forecast)));

    await expect(service.getWeather(location)).resolves.toMatchObject({
      current: { status: 'available' },
      forecast: { status: 'available' },
    });
  });

  it('returns a normalized failure when both sections are malformed', async () => {
    const client = fixtureClient();
    vi.spyOn(client, 'fetchForecast').mockResolvedValue({
      ...forecast,
      current: null,
      daily: null,
    });
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));

    await expect(service.getWeather(location)).rejects.toMatchObject({
      reason: 'PROVIDER_INVALID_RESPONSE',
    });
  });

  it('uses a stale forecast after invalid daily data and recovers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = fixtureClient();
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, daily: { time: [1_774_652_400], sunrise: [] } });
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const partial = await service.getWeather(location);
    expect(partial.current).toMatchObject({ status: 'available', freshness: { isStale: false } });
    expect(partial.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

    if (original.forecast.status !== 'available' || partial.forecast.status !== 'available') {
      throw new Error('Expected available forecast');
    }

    expect(partial.forecast.freshness.retrievedAt).toBe(original.forecast.freshness.retrievedAt);

    fetch.mockResolvedValue(forecast);

    const recovered = await service.getWeather(location);
    expect(recovered.forecast).toMatchObject({
      status: 'available',
      freshness: { isStale: false },
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('uses stale current data for an invalid current response and recovers', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = fixtureClient();
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const first = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, current: { time: 1_774_744_200, is_day: 4 } });
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const partial = await service.getWeather(location);
    expect(partial.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(partial.forecast).toMatchObject({ status: 'available', freshness: { isStale: false } });

    if (first.current.status !== 'available' || partial.current.status !== 'available') {
      throw new Error('Expected available current weather');
    }

    expect(partial.current.freshness.retrievedAt).toBe(first.current.freshness.retrievedAt);

    fetch.mockResolvedValue(forecast);

    const recovered = await service.getWeather(location);
    expect(recovered.current).toMatchObject({ status: 'available', freshness: { isStale: false } });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('returns an invalid current section with a valid forecast when no stale current exists', async () => {
    const client = fixtureClient();
    const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue({
      ...forecast,
      current: { time: 1_774_744_200, temperature_2m: 'bad' },
    });
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));

    const result = await service.getWeather(location);
    expect(result.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.forecast.status).toBe('available');

    await service.getWeather(location);

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('resolves the production Open-Meteo provider binding', async () => {
    const production = await NestFactory.createApplicationContext(AppModule, { logger: false });
    try {
      expect(production.get(WEATHER_PROVIDER)).toBeInstanceOf(OpenMeteoWeatherProvider);
      expect(production.get(WeatherService)).toBeInstanceOf(WeatherService);
    } finally {
      await production.close();
    }
  });

  it('does not cache normalization failures', async () => {
    const provider = fixtureClient();
    vi.spyOn(provider, 'fetchForecast').mockResolvedValue({
      ...forecast,
      daily: { ...forecast.daily, sunrise: [] },
    });
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));

    await expect(service.getWeather(location)).resolves.toMatchObject({
      forecast: { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' },
      current: { status: 'available' },
    });
    await expect(service.getWeather(location)).resolves.toMatchObject({
      forecast: { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' },
      current: { status: 'available' },
    });
    expect(provider.fetchForecast).toHaveBeenCalledTimes(2);
  });

  it('serves independently bounded stale sections and recovers after an outage', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = fixtureClient();
    const fetch = vi.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const original = await service.getWeather(location);

    fetch.mockRejectedValue(new OpenMeteoProviderError('HTTP_ERROR', 'limited', 429));
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const stale = await service.getWeather(location);
    expect(stale.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

    if (
      original.current.status !== 'available' ||
      stale.current.status !== 'available' ||
      original.forecast.status !== 'available'
    ) {
      throw new Error('Expected available sections');
    }

    expect(stale.current.data).toEqual(original.current.data);
    expect(stale.current.freshness.retrievedAt).toBe(original.current.freshness.retrievedAt);

    vi.setSystemTime(new Date('2026-03-28T18:00:00Z'));

    const forecastOnly = await service.getWeather(location);
    expect(forecastOnly.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' });
    expect(forecastOnly.forecast).toEqual({
      ...original.forecast,
      freshness: { ...original.forecast.freshness, isStale: true },
    });

    fetch.mockResolvedValue(forecast);
    vi.setSystemTime(new Date('2026-03-28T18:01:00Z'));

    const recovered = await service.getWeather(location);
    expect(recovered.current).toMatchObject({
      status: 'available',
      freshness: { retrievedAt: '2026-03-28T18:01:00.000Z', isStale: false },
    });
  });

  it('retains current weather when only the forecast is too old', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = fixtureClient();
    const fetch = vi.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));

    const cached = await service.getWeather(location);
    if (cached.forecast.status !== 'available') {
      throw new Error('Expected available forecast');
    }

    cached.forecast.freshness = {
      retrievedAt: '2026-03-27T12:00:00.000Z',
      staleAt: '2026-03-27T12:15:00.000Z',
      isStale: false,
    };
    fetch.mockRejectedValue(new Error('offline'));
    vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const result = await service.getWeather(location);
    expect(result.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(result.forecast).toEqual({ status: 'unavailable', reason: 'INTERNAL_ERROR' });
  });

  it('does not serve forecast at or beyond its retention limit', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = fixtureClient();
    const fetch = vi.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));

    await service.getWeather(location);

    fetch.mockRejectedValue(new Error('offline'));
    vi.setSystemTime(new Date('2026-03-29T12:00:00Z'));

    await expect(service.getWeather(location)).rejects.toMatchObject({ reason: 'INTERNAL_ERROR' });
  });
});
