import { WeatherController } from './weather.controller';
import { WeatherService } from './weather.service';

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
  location: { ...location, timezone: 'Europe/Budapest' },
  current: {
    temperatureC: 12,
    weather: { condition: 'clear', isDay: true, providerCode: 0 },
    observedAt: '2026-01-01T00:00:00Z',
  },
  daily: [],
  freshness,
  currentFreshness: freshness,
};

describe('WeatherController', () => {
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
          location: weather.location,
          temperatureC: 12,
          weather: weather.current.weather,
          observedAt: weather.current.observedAt,
          freshness,
        },
      },
      { status: 'unavailable' },
    ]);
  });

  it('does not fabricate a current summary for forecast-only data', async () => {
    const getWeather = jest.fn().mockResolvedValue({
      ...weather,
      current: null,
      currentStatus: 'unavailable',
      forecastFreshness: freshness,
    });
    const controller = new WeatherController({ getWeather } as unknown as WeatherService);
    await expect(controller.current({ requestId: 'id', location })).rejects.toThrow(
      'Current weather unavailable',
    );
  });
});
