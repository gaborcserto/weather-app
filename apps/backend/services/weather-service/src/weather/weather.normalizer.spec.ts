import type { OpenMeteoForecastResponse } from '../integrations/open-meteo/open-meteo.types';
import { normalizeWeather, summarizeCurrentWeather } from './weather.normalizer';

const providerForecast: OpenMeteoForecastResponse = {
  timezone: 'Europe/Budapest',
  current: {
    time: 1774744200,
    temperature_2m: 12,
    apparent_temperature: 11,
    relative_humidity_2m: 60,
    weather_code: 3,
    is_day: 1,
    pressure_msl: 1012,
    wind_speed_10m: 9,
    wind_direction_10m: 180,
    wind_gusts_10m: 18,
    cloud_cover: 80,
    precipitation: 0,
  },
  hourly: { time: [1774742400, 1774746000], visibility: [10000, 9000], dew_point_2m: [4, 5] },
  daily: {
    time: [1774652400, 1774738800],
    temperature_2m_min: [4, 5],
    temperature_2m_max: [14, 15],
    precipitation_sum: [0, 2],
    precipitation_probability_max: [0, 40],
    weather_code: [3, 61],
    sunrise: [1774674660, 1774760940],
    sunset: [1774719480, 1774805940],
    uv_index_max: [3, 4],
  },
};
const location = {
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 47.5,
  longitude: 19,
};

describe('normalizeWeather', () => {
  it('normalizes current values, complete daily forecasts, local dates and solar times', () => {
    const result = normalizeWeather({
      provider: providerForecast,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 900000,
    });

    expect(result.current).toMatchObject({
      temperatureC: 12,
      dewPointC: 4,
      visibilityMeters: 10000,
      weather: { condition: 'overcast', isDay: true, providerCode: 3 },
    });
    expect(result.daily).toHaveLength(2);
    expect(result.daily[0]).toMatchObject({
      date: '2026-03-28',
      sunrise: '2026-03-28T06:11',
      sunset: '2026-03-28T18:38',
    });
    expect(result.freshness.staleAt).toBe('2026-03-28T12:15:00.000Z');
  });

  it('keeps absent and nullable measurements null and unknown conditions unknown', () => {
    const sparse = {
      ...providerForecast,
      current: { time: 1774744200, temperature_2m: null, weather_code: 999, is_day: null },
      hourly: { time: [1774744200], visibility: [null] },
    };
    const result = normalizeWeather({
      provider: sparse,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.current.temperatureC).toBeNull();
    expect(result.current.apparentTemperatureC).toBeNull();
    expect(result.current.dewPointC).toBeNull();
    expect(result.current.visibilityMeters).toBeNull();
    expect(result.current.weather).toEqual({
      condition: 'unknown',
      isDay: null,
      providerCode: 999,
    });
  });

  it('rejects inconsistent daily arrays', () => {
    const invalid = {
      ...providerForecast,
      daily: { ...providerForecast.daily, sunrise: [1774674660] },
    };
    expect(() =>
      normalizeWeather({
        provider: invalid,
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      }),
    ).toThrow('Inconsistent daily field: sunrise');
  });

  it('uses the returned IANA timezone for locations across DST and different zones', () => {
    const beforeDst = normalizeWeather({
      provider: providerForecast,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });
    const tokyo = normalizeWeather({
      provider: { ...providerForecast, timezone: 'Asia/Tokyo' },
      location: { ...location, name: 'Tokyo', country: 'Japan', countryCode: 'JP' },
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(beforeDst.daily[0].date).toBe('2026-03-28');
    expect(beforeDst.daily[1].date).toBe('2026-03-29');
    expect(tokyo.location.timezone).toBe('Asia/Tokyo');
    expect(tokyo.daily[0].sunrise).not.toBe(beforeDst.daily[0].sunrise);
  });

  it('creates a compact favorite summary without provider fields', () => {
    const weather = normalizeWeather({
      provider: providerForecast,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(summarizeCurrentWeather(weather)).toEqual({
      location: weather.location,
      temperatureC: 12,
      weather: weather.current.weather,
      observedAt: weather.current.observedAt,
      freshness: weather.freshness,
    });
  });
});
