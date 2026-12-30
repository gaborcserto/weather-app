import { describe, expect, it } from 'vitest';

import { summarizeCurrentWeather } from '../../weather/weather.summary';
import { normalizeWeather } from './open-meteo.normalizer';
import type { OpenMeteoForecastResponse } from './open-meteo.types';

const providerForecast = {
  latitude: 47.5,
  longitude: 19,
  timezone: 'Europe/Budapest',
  utc_offset_seconds: 3600,
  current_units: {
    interval: 'seconds',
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
    uv_index: '',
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
  current: {
    time: 1774742400,
    interval: 900,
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
    uv_index: 2.35,
  },
  hourly: { time: [1774742400, 1774746000], visibility: [10000, 9000], dew_point_2m: [4, 5] },
  // The first row is the local day before the forecast (past_days=1), which the normalizer splits off.
  daily: {
    time: [1774566000, 1774652400, 1774738800],
    temperature_2m_min: [3, 4, 5],
    temperature_2m_max: [13, 14, 15],
    precipitation_sum: [1, 0, 2],
    precipitation_probability_max: [20, 0, 40],
    weather_code: [2, 3, 61],
    sunrise: [1774588260, 1774674660, 1774760940],
    sunset: [1774633080, 1774719480, 1774805940],
    uv_index_max: [2, 3, 4],
  },
} satisfies OpenMeteoForecastResponse;

const location = {
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 47.5,
  longitude: 19,
};

describe('normalizeWeather', () => {
  it.each([
    ['UTC', 0, '2026-01-02T00:00:00Z'],
    ['Asia/Kathmandu', 20700, '2026-01-01T18:15:00Z'],
    ['America/New_York', -18000, '2026-01-02T05:00:00Z'],
  ])('uses the fixed offset for the forecast boundary in %s', (timezone, offset, start) => {
    const time = Date.parse(start) / 1000;

    const result = normalizeWeather({
      provider: {
        ...providerForecast,
        timezone,
        utc_offset_seconds: offset,
        daily: { time: [time - 86400, time] },
      },
      location,
      retrievedAt: '2026-01-01T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.forecast).toMatchObject({
      status: 'available',
      data: [
        {
          date: '2026-01-02',
          aggregationStart: new Date(time * 1000).toISOString(),
          aggregationEnd: new Date((time + 86400) * 1000).toISOString(),
        },
      ],
    });
  });

  it.each([
    ['2026-03-28T23:00:00Z', '2026-03-29', '2026-03-30'],
    ['2026-10-24T23:00:00Z', '2026-10-25', '2026-10-26'],
  ])('retains fixed 24-hour boundaries across DST from %s', (start, firstDate, secondDate) => {
    const time = Date.parse(start) / 1000;

    const result = normalizeWeather({
      provider: { ...providerForecast, daily: { time: [time - 86400, time, time + 86400] } },
      location,
      retrievedAt: '2026-01-01T00:00:00Z',
      freshnessMs: 0,
    });

    expect(result.forecast).toMatchObject({
      status: 'available',
      data: [
        {
          date: firstDate,
          aggregationStart: new Date(time * 1000).toISOString(),
          aggregationEnd: new Date((time + 86400) * 1000).toISOString(),
        },
        { date: secondDate, aggregationStart: new Date((time + 86400) * 1000).toISOString() },
      ],
    });
  });

  it.each([undefined, null, '3600', 1.5, 60000])(
    'isolates invalid offset %o to forecast',
    (offset) => {
      const result = normalizeWeather({
        provider: { ...providerForecast, utc_offset_seconds: offset },
        location,
        retrievedAt: '2026-01-01T00:00:00Z',
        freshnessMs: 0,
      });

      expect(result.current.status).toBe('available');
      expect(result.forecast).toEqual({
        status: 'unavailable',
        reason: 'PROVIDER_INVALID_RESPONSE',
      });
    },
  );

  it.each(['2026-03-29T02:30', '2026-10-25T02:30'])(
    'rejects offset-free solar time %s rather than interpreting a DST gap or repeat',
    (sunrise) => {
      const result = normalizeWeather({
        provider: { ...providerForecast, daily: { time: [1774652400], sunrise: [sunrise] } },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      });

      expect(result.current.status).toBe('available');
      expect(result.forecast).toEqual({
        status: 'unavailable',
        reason: 'PROVIDER_INVALID_RESPONSE',
      });
    },
  );

  it.each([900, 3600])(
    'retains the %i second accumulation interval for zero precipitation',
    (interval) => {
      const result = normalizeWeather({
        provider: { ...providerForecast, current: { ...providerForecast.current, interval } },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 900000,
      });

      expect(result.current).toMatchObject({
        status: 'available',
        data: { precipitation: 0, precipitationIntervalSeconds: interval },
      });
      expect(result.forecast).toMatchObject({
        status: 'available',
        data: [
          { precipitation: 0, maximumHourlyPrecipitationProbabilityPercent: 0 },
          { precipitation: 2, maximumHourlyPrecipitationProbabilityPercent: 40 },
        ],
      });
    },
  );

  it.each([undefined, null, 0, -1, 0.5, '900', Infinity])(
    'rejects invalid precipitation interval %o independently of forecast',
    (interval) => {
      const result = normalizeWeather({
        provider: { ...providerForecast, current: { ...providerForecast.current, interval } },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      });

      expect(result.current).toEqual({
        status: 'unavailable',
        reason: 'PROVIDER_INVALID_RESPONSE',
      });
      expect(result.forecast.status).toBe('available');
    },
  );

  it.each([undefined, null])(
    'does not require an interval for absent precipitation %o',
    (precipitation) => {
      const result = normalizeWeather({
        provider: { ...providerForecast, current: { time: 1774742400, precipitation } },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      });

      expect(result.current).toMatchObject({
        status: 'available',
        data: { precipitation: null, precipitationIntervalSeconds: null },
      });
    },
  );

  it.each([undefined, 'minutes'])(
    'rejects interval unit %o for a supplied accumulation',
    (interval) => {
      const result = normalizeWeather({
        provider: {
          ...providerForecast,
          current_units: { ...providerForecast.current_units, interval },
        },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      });

      expect(result.current).toEqual({
        status: 'unavailable',
        reason: 'PROVIDER_INVALID_RESPONSE',
      });
      expect(result.forecast.status).toBe('available');
    },
  );

  // Hourly values at 2026-03-29 00:00 and 01:00 UTC; current conditions use a 15-minute grid.
  it.each([
    ['on the hour', 1774742400, 4, 10],
    ['at quarter past', 1774743300, 4, 10],
    ['at half past', 1774744200, 4, 10],
    ['at quarter to', 1774745100, 4, 10],
    ['on the next hour', 1774746000, 5, 9],
    ['just before the next hourly time would follow', 1774749599, 5, 9],
    ['before the first hourly time', 1774742399, null, null],
    ['an hour or more after the last hourly time', 1774749600, null, null],
  ])(
    'uses the hourly value of the hour containing an observation %s',
    (_, time, dewPoint, visibility) => {
      const result = normalizeWeather({
        provider: { ...providerForecast, current: { ...providerForecast.current, time } },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 900000,
      });

      expect(result.current).toMatchObject({ status: 'available', data: { dewPoint, visibility } });
      expect(result.forecast.status).toBe('available');
    },
  );

  it('takes the local midnight hour for an observation just after midnight', () => {
    // 22:00 and 23:00 UTC are 23:00 and 00:00 in Budapest (UTC+1) on 2026-01-01/02.
    const result = normalizeWeather({
      provider: {
        ...providerForecast,
        current: { ...providerForecast.current, time: 1767309300 },
        hourly: { time: [1767304800, 1767308400], dew_point_2m: [2, -1], visibility: [8000, 6000] },
      },
      location,
      retrievedAt: '2026-01-01T23:15:00Z',
      freshnessMs: 0,
    });

    expect(result.current).toMatchObject({ data: { dewPoint: -1, visibility: 6 } });
  });

  it('never falls back to an earlier hour when the containing hour has no value', () => {
    const result = normalizeWeather({
      provider: {
        ...providerForecast,
        current: { ...providerForecast.current, time: 1774746900 },
        hourly: { ...providerForecast.hourly, dew_point_2m: [4, null] },
      },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.current).toMatchObject({ data: { dewPoint: null, visibility: 9 } });
  });

  it('reads nothing from an incomplete response that lacks the containing hour', () => {
    const result = normalizeWeather({
      provider: {
        ...providerForecast,
        current: { ...providerForecast.current, time: 1774746900 },
        hourly: { time: [1774742400], dew_point_2m: [4], visibility: [10000] },
      },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.current).toMatchObject({ data: { dewPoint: null, visibility: null } });
  });

  it('normalizes imperial source units and converts pressure and visibility', () => {
    const imperial = {
      ...providerForecast,
      hourly: { ...providerForecast.hourly, visibility: [5280, 4752] },
      current: {
        ...providerForecast.current,
        temperature_2m: -40,
        pressure_msl: 1013.25,
        wind_speed_10m: 10,
        precipitation: 0.5,
      },
      current_units: {
        ...providerForecast.current_units,
        temperature_2m: '°F',
        apparent_temperature: '°F',
        wind_speed_10m: 'mp/h',
        wind_gusts_10m: 'mp/h',
        precipitation: 'inch',
      },
      hourly_units: { visibility: 'ft', dew_point_2m: '°F' },
      daily_units: {
        ...providerForecast.daily_units,
        temperature_2m_min: '°F',
        temperature_2m_max: '°F',
        precipitation_sum: 'inch',
      },
    };

    const result = normalizeWeather({
      provider: imperial,
      location,
      unitSystem: 'imperial',
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.unitSystem).toBe('imperial');
    expect(result.units).toMatchObject({
      temperature: 'fahrenheit',
      visibility: 'miles',
      pressure: 'inches-of-mercury',
    });
    expect(result.current).toMatchObject({
      status: 'available',
      data: {
        temperature: -40,
        windSpeed: 10,
        precipitation: 0.5,
        precipitationIntervalSeconds: 900,
      },
    });

    if (result.current.status !== 'available') {
      throw new Error('Expected current');
    }

    expect(result.current.data.visibility).toBe(1);
    expect(result.current.data.pressure).toBeCloseTo(29.9213, 3);
    expect(result.forecast.status).toBe('available');

    for (const invalid of [
      { ...imperial, current_units: { ...imperial.current_units, wind_speed_10m: 'mph' } },
      { ...imperial, hourly_units: { ...imperial.hourly_units, visibility: 'm' } },
    ]) {
      const rejected = normalizeWeather({
        provider: invalid,
        location,
        unitSystem: 'imperial',
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      });

      expect(rejected.current).toEqual({
        status: 'unavailable',
        reason: 'PROVIDER_INVALID_RESPONSE',
      });
      expect(rejected.forecast.status).toBe('available');
    }

    const metric = normalizeWeather({
      provider: providerForecast,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    if (metric.forecast.status !== 'available' || result.forecast.status !== 'available') {
      throw new Error('Expected available forecasts');
    }

    expect(
      result.forecast.data.map(({ date, aggregationStart, aggregationEnd, sunrise, sunset }) => ({
        date,
        aggregationStart,
        aggregationEnd,
        sunrise,
        sunset,
      })),
    ).toEqual(
      metric.forecast.data.map(({ date, aggregationStart, aggregationEnd, sunrise, sunset }) => ({
        date,
        aggregationStart,
        aggregationEnd,
        sunrise,
        sunset,
      })),
    );

    const betweenHours = normalizeWeather({
      provider: { ...imperial, current: { ...imperial.current, time: 1774744200 } },
      location,
      unitSystem: 'imperial',
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(betweenHours.current).toMatchObject({
      status: 'available',
      data: { dewPoint: 4, visibility: 1 },
    });
  });

  it.each(['current_units', 'hourly_units', 'daily_units'] as const)(
    'isolates missing %s metadata',
    (field) => {
      const result = normalizeWeather({
        provider: { ...providerForecast, [field]: null },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      });

      expect(result.current.status).toBe(field === 'daily_units' ? 'available' : 'unavailable');
      expect(result.forecast.status).toBe(field === 'daily_units' ? 'unavailable' : 'available');
    },
  );

  it('rejects incompatible measurement metadata for only the affected section', () => {
    const result = normalizeWeather({
      provider: {
        ...providerForecast,
        current_units: { ...providerForecast.current_units, temperature_2m: '°F' },
      },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.forecast.status).toBe('available');
  });

  it.each([
    ['current_units', { ...providerForecast.current_units, temperature_2m: undefined }, 'current'],
    ['hourly_units', { ...providerForecast.hourly_units, visibility: 'km' }, 'current'],
    ['daily_units', { ...providerForecast.daily_units, precipitation_sum: 'inch' }, 'forecast'],
    ['daily_units', 'invalid', 'forecast'],
  ] as const)('rejects invalid %s metadata independently', (field, metadata, section) => {
    const result = normalizeWeather({
      provider: { ...providerForecast, [field]: metadata },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result[section]).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result[section === 'current' ? 'forecast' : 'current'].status).toBe('available');
  });

  it.each([
    undefined,
    null,
    {},
    { time: 'bad' },
    { time: [null] },
    { time: ['2026-02-30'] },
    { time: [Infinity] },
    { time: [1e20] },
    { time: [1774652400, 1774652400] },
    { time: [1774738800, 1774652400] },
    { time: [1774652400], temperature_2m_min: 'bad' },
    { time: [1774652400], temperature_2m_min: ['bad'] },
    { time: [1774652400], temperature_2m_max: [NaN] },
    { time: [1774652400], precipitation_sum: [-1] },
    { time: [1774652400], precipitation_probability_max: [101] },
    { time: [1774652400], weather_code: [1.5] },
    { time: [1774652400], uv_index_max: [-1] },
    { time: [1774652400], sunrise: [1e20] },
    { time: [1774652400], sunset: [] },
  ])('rejects malformed daily data while preserving current: %o', (daily) => {
    const result = normalizeWeather({
      provider: { ...providerForecast, daily },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.forecast).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.current.status).toBe('available');
  });

  it('keeps the preceding local day out of the forecast period', () => {
    const result = normalizeWeather({
      provider: providerForecast,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.precedingDay).toEqual({
      status: 'available',
      data: {
        date: expect.any(String),
        sunrise: new Date(1774588260 * 1000).toISOString(),
        sunset: new Date(1774633080 * 1000).toISOString(),
      },
      freshness: expect.any(Object),
    });
    expect(result.forecast.status).toBe('available');
    if (result.forecast.status !== 'available' || result.precedingDay.status !== 'available') {
      throw new Error('Expected both sections to be available');
    }
    expect(result.forecast.data).toHaveLength(2);
    expect(
      Date.parse(result.forecast.data[0].date) - Date.parse(result.precedingDay.data.date),
    ).toBe(86_400_000);
    expect(result.forecast.data.map((day) => day.date)).not.toContain(
      result.precedingDay.data.date,
    );
  });

  it('reports the preceding day unavailable when the provider returns no daily rows', () => {
    const result = normalizeWeather({
      provider: { ...providerForecast, daily: { time: [] } },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.forecast).toMatchObject({ status: 'available', data: [] });
    expect(result.precedingDay).toEqual({ status: 'unavailable', reason: 'NO_DATA' });
  });

  it('rejects a preceding row that is not adjacent to the forecast', () => {
    const result = normalizeWeather({
      provider: { ...providerForecast, daily: { time: [1774566000, 1774825200] } },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.forecast).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.precedingDay).toEqual({
      status: 'unavailable',
      reason: 'PROVIDER_INVALID_RESPONSE',
    });
  });

  it('accepts empty forecasts and optional null values with unknown weather codes', () => {
    const input = { location, retrievedAt: '2026-03-28T12:00:00Z', freshnessMs: 0 };

    const empty = normalizeWeather({
      ...input,
      provider: { ...providerForecast, daily: { time: [] } },
    });

    expect(empty.forecast).toMatchObject({ status: 'available', data: [] });

    const unknown = normalizeWeather({
      ...input,
      provider: {
        ...providerForecast,
        daily: {
          time: [1774566000, 1774652400],
          weather_code: [3, 999],
          sunrise: [1774588260, null],
        },
      },
    });

    expect(unknown.forecast).toMatchObject({
      status: 'available',
      data: [
        {
          weather: { condition: 'unknown', intensity: null, isDay: null },
          sunrise: null,
          precipitation: null,
        },
      ],
    });
  });

  it.each([
    undefined,
    null,
    'invalid',
    {},
    { time: '1774744200' },
    { time: Infinity },
    { time: 1e20 },
    { time: 1774744200, temperature_2m: '12' },
    { time: 1774744200, pressure_msl: NaN },
    { time: 1774744200, relative_humidity_2m: 101 },
    { time: 1774744200, cloud_cover: -1 },
    { time: 1774744200, wind_speed_10m: -1 },
    { time: 1774744200, wind_direction_10m: 361 },
    { time: 1774744200, precipitation: -1 },
    { time: 1774744200, is_day: 2 },
    { time: 1774744200, weather_code: 3.5 },
  ])('rejects invalid current data while keeping forecast: %o', (current) => {
    const result = normalizeWeather({
      provider: { ...providerForecast, current },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 900000,
    });

    expect(result.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.forecast.status).toBe('available');
  });

  it.each([
    null,
    {},
    { time: ['1774742400'], visibility: [10000] },
    { time: [1774744200], visibility: ['bad'] },
    { time: [1774744200], visibility: [] },
  ])('rejects malformed hourly inputs used by current weather: %o', (hourly) => {
    const result = normalizeWeather({
      provider: { ...providerForecast, hourly },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.forecast.status).toBe('available');
  });

  it('normalizes current values, complete daily forecasts, local dates and solar times', () => {
    const result = normalizeWeather({
      provider: providerForecast,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 900000,
    });

    expect(result).toMatchObject({
      unitSystem: 'metric',
      units: { temperature: 'celsius', visibility: 'kilometers' },
    });

    if (result.current.status !== 'available') {
      throw new Error('Expected current weather');
    }

    expect(result.current.data).toMatchObject({
      temperature: 12,
      dewPoint: 4,
      visibility: 10,
      weather: { condition: 'overcast', intensity: null, isDay: true },
    });

    if (result.forecast.status !== 'available') {
      throw new Error('Expected forecast');
    }

    expect(result.forecast.data).toHaveLength(2);
    expect(result.current.data.weather).toEqual({
      condition: 'overcast',
      intensity: null,
      isDay: true,
    });
    expect(result.forecast.data[0].weather).toEqual({
      condition: 'overcast',
      intensity: null,
      isDay: null,
    });
    expect(result.forecast.data[0]).toMatchObject({
      date: '2026-03-28',
      sunrise: '2026-03-28T05:11:00.000Z',
      sunset: '2026-03-28T17:38:00.000Z',
    });
    expect(result.current.freshness.staleAt).toBe('2026-03-28T12:15:00.000Z');
  });

  it('maps the current UV index and the graded condition intensity', () => {
    const result = normalizeWeather({
      provider: { ...providerForecast, current: { ...providerForecast.current, weather_code: 65 } },
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.current).toMatchObject({
      status: 'available',
      data: { uvIndex: 2.35, weather: { condition: 'rain', intensity: 'heavy', isDay: true } },
    });
  });

  it.each([[-1], [Number.POSITIVE_INFINITY], ['3']])(
    'rejects an invalid current UV index %o',
    (uvIndex) => {
      const result = normalizeWeather({
        provider: {
          ...providerForecast,
          current: { ...providerForecast.current, uv_index: uvIndex },
        },
        location,
        retrievedAt: '2026-03-28T12:00:00Z',
        freshnessMs: 0,
      });

      expect(result.current).toEqual({
        status: 'unavailable',
        reason: 'PROVIDER_INVALID_RESPONSE',
      });
    },
  );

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

    if (result.current.status !== 'available') {
      throw new Error('Expected current weather');
    }

    expect(result.current.data.temperature).toBeNull();
    expect(result.current.data.apparentTemperature).toBeNull();
    expect(result.current.data.dewPoint).toBeNull();
    expect(result.current.data.visibility).toBeNull();
    expect(result.current.data.uvIndex).toBeNull();
    expect(result.current.data.weather).toEqual({
      condition: 'unknown',
      intensity: null,
      isDay: null,
    });
  });

  it('rejects inconsistent daily arrays', () => {
    const invalid = {
      ...providerForecast,
      daily: { ...providerForecast.daily, sunrise: [1774674660] },
    };

    const result = normalizeWeather({
      provider: invalid,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    expect(result.forecast).toEqual({ status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' });
    expect(result.current.status).toBe('available');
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

    if (beforeDst.forecast.status !== 'available' || tokyo.forecast.status !== 'available') {
      throw new Error('Expected forecast');
    }

    expect(beforeDst.forecast.data[0].date).toBe('2026-03-28');
    expect(beforeDst.forecast.data[1].date).toBe('2026-03-29');
    expect(tokyo.location.timezone).toBe('Asia/Tokyo');
    expect(tokyo.forecast.data[0].sunrise).toBe(beforeDst.forecast.data[0].sunrise);
  });

  it('creates a compact favorite summary without provider fields', () => {
    const weather = normalizeWeather({
      provider: providerForecast,
      location,
      retrievedAt: '2026-03-28T12:00:00Z',
      freshnessMs: 0,
    });

    if (weather.current.status !== 'available') {
      throw new Error('Expected current weather');
    }

    expect(summarizeCurrentWeather(weather)).toEqual({
      unitSystem: weather.unitSystem,
      units: weather.units,
      location: weather.location,
      temperature: 12,
      weather: { condition: 'overcast', intensity: null, isDay: true },
      observedAt: weather.current.data.observedAt,
      freshness: weather.current.freshness,
    });
  });
});
