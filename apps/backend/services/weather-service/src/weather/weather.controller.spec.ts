import { WeatherController } from './weather.controller';
import { WeatherService } from './weather.service';
import { WEATHER_UNIT_PROFILES } from '@weather-news/contracts';

const location = {
  latitude: 47.5,
  longitude: 19,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
};
const freshness = {
  retrievedAt: '2026-01-01T00:00:00Z',
  staleAt: '2026-01-01T00:15:00Z',
  isStale: true,
};
const weather = {
  unitSystem: 'metric',
  units: WEATHER_UNIT_PROFILES.metric,
  location: { ...location, timezone: 'Europe/Budapest' },
  current: {
    status: 'available',
    data: {
      temperature: 12,
      weather: { condition: 'clear', isDay: true },
      observedAt: '2026-01-01T00:00:00Z',
    },
    freshness,
  },
  forecast: { status: 'available', data: [], freshness },
};

describe('WeatherController', () => {
  it('passes the requested unit system to the service over TCP', async () => {
    const getWeather = jest.fn().mockResolvedValue(weather);
    const controller = new WeatherController({ getWeather } as unknown as WeatherService);
    const requested = { ...location, unitSystem: 'imperial' as const };

    await controller.forecast({ requestId: 'id', location: requested });
    expect(getWeather).toHaveBeenCalledWith(requested, 'id');
  });

  it('returns current summaries and isolates failures in a batch', async () => {
    const getWeather = jest
      .fn()
      .mockResolvedValueOnce(weather)
      .mockRejectedValueOnce(new Error('offline'));
    const controller = new WeatherController({ getWeather } as unknown as WeatherService);

    const result = await controller.batch({ requestId: 'id', locations: [location, location] });

    expect(result.results).toEqual([
      {
        status: 'available',
        data: {
          unitSystem: 'metric',
          units: WEATHER_UNIT_PROFILES.metric,
          location: weather.location,
          temperature: 12,
          weather: weather.current.data.weather,
          observedAt: weather.current.data.observedAt,
          freshness,
        },
      },
      { status: 'unavailable', reason: 'INTERNAL_ERROR' },
    ]);
  });

  it('does not fabricate a current summary for forecast-only data', async () => {
    const getWeather = jest.fn().mockResolvedValue({
      ...weather,
      current: { status: 'unavailable', reason: 'NO_DATA' },
    });
    const controller = new WeatherController({ getWeather } as unknown as WeatherService);

    await expect(controller.current({ requestId: 'id', location })).rejects.toMatchObject({
      error: { code: 'NO_DATA' },
    });
  });
});
