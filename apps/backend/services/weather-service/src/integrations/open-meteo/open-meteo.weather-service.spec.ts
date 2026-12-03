import type { OpenMeteoForecastResponse } from './open-meteo.types';
import { NestFactory } from '@nestjs/core';
import { OpenMeteoClient, OpenMeteoProviderError } from './open-meteo.client';
import { OpenMeteoWeatherProvider } from './open-meteo.weather-provider';
import { AppModule } from '../../app.module';
import { WEATHER_PROVIDER } from '../../weather/weather.provider';
import { WeatherService } from '../../weather/weather.service';
import { WeatherController } from '../../weather/weather.controller';

const forecast = {
  latitude: 47.5,
  longitude: 19,
  timezone: 'Europe/Budapest',
  utc_offset_seconds: 3600,
  current_units: {
    temperature_2m: '°C',
    apparent_temperature: '°C',
    relative_humidity_2m: '%',
    pressure_msl: 'hPa',
    wind_speed_10m: 'km/h',
    wind_gusts_10m: 'km/h',
    wind_direction_10m: '°',
    cloud_cover: '%',
    precipitation: 'mm',
    weather_code: 'wmo code',
    is_day: '',
  },
  hourly_units: { visibility: 'm', dew_point_2m: '°C' },
  daily_units: {
    temperature_2m_min: '°C',
    temperature_2m_max: '°C',
    precipitation_sum: 'mm',
    precipitation_probability_max: '%',
    weather_code: 'wmo code',
    uv_index_max: '',
  },
  current: { time: 1774744200, temperature_2m: 12, weather_code: 3, is_day: 1 },
  hourly: { time: [1774744200], visibility: [null], dew_point_2m: [null] },
  daily: {
    time: [1774652400],
    temperature_2m_min: [4],
    temperature_2m_max: [14],
    precipitation_sum: [0],
    precipitation_probability_max: [0],
    weather_code: [3],
    sunrise: [1774674660],
    sunset: [1774719480],
    uv_index_max: [3],
  },
} satisfies OpenMeteoForecastResponse;
const location = {
  latitude: 47.5,
  longitude: 19,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
};

describe('WeatherService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('retains the stale forecast after invalid offset metadata and recovers', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = new OpenMeteoClient();
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, utc_offset_seconds: 'invalid' });
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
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
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = new OpenMeteoClient();
    const valid = {
      ...forecast,
      current_units: { ...forecast.current_units, precipitation: 'mm', interval: 'seconds' },
      current: { ...forecast.current, precipitation: 0, interval: 900 },
    };
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(valid);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...valid, current: { ...valid.current, interval: 0 } });
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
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
    const client = new OpenMeteoClient();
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
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(imperial);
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
    const batch = await controller.batch({ requestId: 'id', locations: [requested] });
    expect(summary).toMatchObject({
      unitSystem: 'imperial',
      units: { temperature: 'fahrenheit' },
      temperature: 68,
    });
    expect(batch.results).toEqual([{ status: 'available', data: summary }]);
  });

  it('uses stale current data when hourly timestamps are invalid', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = new OpenMeteoClient();
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, hourly: { ...forecast.hourly, time: ['invalid'] } });
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
    const result = await service.getWeather(location);

    expect(result.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(result.forecast).toMatchObject({ status: 'available', freshness: { isStale: false } });

    if (original.current.status !== 'available' || result.current.status !== 'available') {
      throw new Error('Expected available current weather');
    }

    expect(result.current.data).toEqual(original.current.data);
  });

  it('uses stale current data when current unit metadata is invalid and recovers', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = new OpenMeteoClient();
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);
    fetch.mockResolvedValue({
      ...forecast,
      current_units: { ...forecast.current_units, temperature_2m: '°F' },
    });
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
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
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ ...forecast, latitude: 47.75 })));
    const service = new WeatherService(new OpenMeteoWeatherProvider(new OpenMeteoClient()));
    const original = await service.getWeather(location);
    expect(original.location.latitude).toBe(location.latitude);

    fetch.mockImplementation(
      async () => new Response(JSON.stringify({ ...forecast, latitude: 100 })),
    );
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
    const stale = await service.getWeather(location);
    expect(stale.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

    jest.setSystemTime(new Date('2026-03-28T18:00:00Z'));
    const partial = await service.getWeather(location);
    expect(partial.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(partial.forecast.status).toBe('available');

    jest.setSystemTime(new Date('2026-03-29T12:00:00Z'));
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
    const client = new OpenMeteoClient();
    jest
      .spyOn(client, 'fetchForecast')
      .mockResolvedValue({ ...forecast, current: null, daily: null });
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));

    await expect(service.getWeather(location)).rejects.toMatchObject({
      reason: 'PROVIDER_INVALID_RESPONSE',
    });
  });

  it('coalesces incomplete requests and applies the provider budget to repeated refreshes', async () => {
    const previous = process.env.WEATHER_PROVIDER_BUDGET_MINUTE;
    process.env.WEATHER_PROVIDER_BUDGET_MINUTE = '2';

    try {
      const client = new OpenMeteoClient();
      const fetch = jest
        .spyOn(client, 'fetchForecast')
        .mockResolvedValue({ ...forecast, daily: null });
      const service = new WeatherService(new OpenMeteoWeatherProvider(client));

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
      const started = new Promise<void>((resolve) => {
        notifyStarted = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const client = new OpenMeteoClient();
      const fetch = jest.spyOn(client, 'fetchForecast').mockImplementation(async () => {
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
    jest.useFakeTimers();
    const client = new OpenMeteoClient();
    const fetch = jest
      .spyOn(client, 'fetchForecast')
      .mockResolvedValueOnce({ ...forecast, daily: null })
      .mockRejectedValueOnce(new OpenMeteoProviderError('HTTP_ERROR', 'limited', 429, 60000))
      .mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));

    await service.getWeather(location);
    await service.getWeather(location);
    await service.getWeather(location);
    expect(fetch).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(60000);
    await expect(service.getWeather(location)).resolves.toMatchObject({
      forecast: { status: 'available' },
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('uses a stale forecast after invalid daily data and recovers', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = new OpenMeteoClient();
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const original = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, daily: { time: [1774652400], sunrise: [] } });
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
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
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const client = new OpenMeteoClient();
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(client));
    const first = await service.getWeather(location);

    fetch.mockResolvedValue({ ...forecast, current: { time: 1774744200, is_day: 4 } });
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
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
    const client = new OpenMeteoClient();
    const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue({
      ...forecast,
      current: { time: 1774744200, temperature_2m: 'bad' },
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

  it.each([
    ['NETWORK_ERROR', 'PROVIDER_UNAVAILABLE'],
    ['TIMEOUT', 'PROVIDER_TIMEOUT'],
    ['INVALID_RESPONSE', 'PROVIDER_INVALID_RESPONSE'],
  ] as const)('normalizes %s failures as %s', async (code, reason) => {
    jest.useFakeTimers();
    const provider = new OpenMeteoClient();
    jest
      .spyOn(provider, 'fetchForecast')
      .mockRejectedValue(new OpenMeteoProviderError(code, 'private detail'));
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const result = expect(service.getWeather(location, 'trace-1')).rejects.toMatchObject({
      reason,
    });
    await jest.advanceTimersByTimeAsync(5000);
    await result;
  });

  it('coalesces same-location concurrent requests and serves the populated cache', async () => {
    const provider = new OpenMeteoClient();
    jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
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
      data: { observedAt: new Date(1774744200_000).toISOString() },
    });
    expect(cached.current).toEqual(first.current);
  });

  it('keeps different locations independent and recovers after a provider failure', async () => {
    const provider = new OpenMeteoClient();
    jest
      .spyOn(provider, 'fetchForecast')
      .mockRejectedValueOnce(new Error('failure'))
      .mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));

    await expect(service.getWeather(location)).rejects.toMatchObject({ reason: 'INTERNAL_ERROR' });
    const [first, second] = await Promise.all([
      service.getWeather(location),
      service.getWeather({ ...location, name: 'Other' }),
    ]);
    expect(provider.fetchForecast).toHaveBeenCalledTimes(3);
    expect(first).not.toBe(second);
  });

  it('does not cache normalization failures', async () => {
    const provider = new OpenMeteoClient();
    jest
      .spyOn(provider, 'fetchForecast')
      .mockResolvedValue({ ...forecast, daily: { ...forecast.daily, sunrise: [] } });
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
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = new OpenMeteoClient();
    const fetch = jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const original = await service.getWeather(location);
    fetch.mockRejectedValue(new OpenMeteoProviderError('HTTP_ERROR', 'limited', 429));

    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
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

    jest.setSystemTime(new Date('2026-03-28T18:00:00Z'));
    const forecastOnly = await service.getWeather(location);
    expect(forecastOnly.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' });
    expect(forecastOnly.forecast).toEqual({
      ...original.forecast,
      freshness: { ...original.forecast.freshness, isStale: true },
    });

    fetch.mockResolvedValue(forecast);
    jest.setSystemTime(new Date('2026-03-28T18:01:00Z'));
    const recovered = await service.getWeather(location);
    expect(recovered.current).toMatchObject({
      status: 'available',
      freshness: { retrievedAt: '2026-03-28T18:01:00.000Z', isStale: false },
    });
  });

  it('retains current weather when only the forecast is too old', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = new OpenMeteoClient();
    const fetch = jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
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
    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));

    const result = await service.getWeather(location);

    expect(result.current).toMatchObject({ status: 'available', freshness: { isStale: true } });
    expect(result.forecast).toEqual({ status: 'unavailable', reason: 'INTERNAL_ERROR' });
  });

  it('does not serve forecast at or beyond its retention limit', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = new OpenMeteoClient();
    const fetch = jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    await service.getWeather(location);
    fetch.mockRejectedValue(new Error('offline'));
    jest.setSystemTime(new Date('2026-03-29T12:00:00Z'));
    await expect(service.getWeather(location)).rejects.toMatchObject({ reason: 'INTERNAL_ERROR' });
  });

  it('serves fresh cached locations during a provider cooldown and resumes afterward', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = new OpenMeteoClient();
    const fetch = jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const cached = await service.getWeather(location);
    fetch.mockRejectedValueOnce(new OpenMeteoProviderError('HTTP_ERROR', 'limited', 429, 60000));
    const other = { ...location, name: 'Other' };
    await expect(service.getWeather(other)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    await expect(service.getWeather(location)).resolves.toBe(cached);
    await expect(service.getWeather(other)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    jest.setSystemTime(new Date('2026-03-28T12:01:00Z'));
    fetch.mockResolvedValue(forecast);
    await expect(service.getWeather(other)).resolves.toMatchObject({ current: expect.any(Object) });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('retries a transient server failure once and does not retry a permanent response', async () => {
    jest.useFakeTimers();
    const provider = new OpenMeteoClient();
    const fetch = jest
      .spyOn(provider, 'fetchForecast')
      .mockRejectedValueOnce(new OpenMeteoProviderError('HTTP_ERROR', 'server', 503))
      .mockResolvedValue(forecast);
    const service = new WeatherService(new OpenMeteoWeatherProvider(provider));
    const request = service.getWeather(location);
    await jest.advanceTimersByTimeAsync(1000);
    await expect(request).resolves.toMatchObject({ current: expect.any(Object) });
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockRejectedValue(new OpenMeteoProviderError('HTTP_ERROR', 'bad request', 400));
    await expect(service.getWeather({ ...location, name: 'Other' })).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
