import type { OpenMeteoForecastResponse } from '../integrations/open-meteo/open-meteo.types';
import {
  OpenMeteoClient,
  OpenMeteoProviderError,
} from '../integrations/open-meteo/open-meteo.client';
import { WeatherService } from './weather.service';

const forecast: OpenMeteoForecastResponse = {
  timezone: 'Europe/Budapest',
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
};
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

  it('coalesces same-location concurrent requests and serves the populated cache', async () => {
    const provider = new OpenMeteoClient();
    jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(provider);

    const [first, coalesced] = await Promise.all([
      service.getWeather(location),
      service.getWeather(location),
    ]);

    const cached = await service.getWeather(location);

    expect(provider.fetchForecast).toHaveBeenCalledTimes(1);
    expect(first).toBe(coalesced);
    expect(cached).toBe(first);
    expect(cached.current?.observedAt).toBe(new Date(1774744200_000).toISOString());
    expect(cached.freshness.retrievedAt).toBe(first.freshness.retrievedAt);
  });

  it('keeps different locations independent and recovers after a provider failure', async () => {
    const provider = new OpenMeteoClient();
    jest
      .spyOn(provider, 'fetchForecast')
      .mockRejectedValueOnce(new Error('failure'))
      .mockResolvedValue(forecast);
    const service = new WeatherService(provider);

    await expect(service.getWeather(location)).rejects.toThrow('failure');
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
    const service = new WeatherService(provider);

    await expect(service.getWeather(location)).rejects.toThrow('Inconsistent daily field: sunrise');
    await expect(service.getWeather(location)).rejects.toThrow('Inconsistent daily field: sunrise');
    expect(provider.fetchForecast).toHaveBeenCalledTimes(2);
  });

  it('serves independently bounded stale sections and recovers after an outage', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = new OpenMeteoClient();
    const fetch = jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(provider);
    const original = await service.getWeather(location);
    fetch.mockRejectedValue(new Error('offline'));

    jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));
    const stale = await service.getWeather(location);
    expect(stale.current).toEqual(original.current);
    expect(stale.freshness).toMatchObject({
      retrievedAt: original.freshness.retrievedAt,
      isStale: true,
    });

    jest.setSystemTime(new Date('2026-03-28T18:00:00Z'));
    const forecastOnly = await service.getWeather(location);
    expect(forecastOnly.current).toBeNull();
    expect(forecastOnly.daily).toEqual(original.daily);
    expect(forecastOnly.forecastFreshness?.retrievedAt).toBe(original.freshness.retrievedAt);

    fetch.mockResolvedValue(forecast);
    const recovered = await service.getWeather(location);
    expect(recovered.current).not.toBeNull();
    expect(recovered.freshness).toMatchObject({
      retrievedAt: '2026-03-28T18:00:00.000Z',
      isStale: false,
    });
  });

  it('does not serve forecast at or beyond its retention limit', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = new OpenMeteoClient();
    const fetch = jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(provider);
    await service.getWeather(location);
    fetch.mockRejectedValue(new Error('offline'));
    jest.setSystemTime(new Date('2026-03-29T12:00:00Z'));
    await expect(service.getWeather(location)).rejects.toThrow('offline');
  });

  it('serves fresh cached locations during a provider cooldown and resumes afterward', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
    const provider = new OpenMeteoClient();
    const fetch = jest.spyOn(provider, 'fetchForecast').mockResolvedValue(forecast);
    const service = new WeatherService(provider);
    const cached = await service.getWeather(location);
    fetch.mockRejectedValueOnce(new OpenMeteoProviderError('HTTP_ERROR', 'limited', 429, 60000));
    const other = { ...location, name: 'Other' };
    await expect(service.getWeather(other)).rejects.toMatchObject({ status: 429 });
    await expect(service.getWeather(location)).resolves.toBe(cached);
    await expect(service.getWeather(other)).rejects.toThrow('budget exhausted');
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
    const service = new WeatherService(provider);
    const request = service.getWeather(location);
    await jest.advanceTimersByTimeAsync(1000);
    await expect(request).resolves.toMatchObject({ current: expect.any(Object) });
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockRejectedValue(new OpenMeteoProviderError('HTTP_ERROR', 'bad request', 400));
    await expect(service.getWeather({ ...location, name: 'Other' })).rejects.toMatchObject({
      status: 400,
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
