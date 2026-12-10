import { OpenMeteoClient } from './open-meteo.client';
import type { OpenMeteoAirQualityResponse, OpenMeteoForecastResponse } from './open-meteo.types';

export const forecast = {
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
  current: { time: 1_774_744_200, temperature_2m: 12, weather_code: 3, is_day: 1, uv_index: 1.5 },
  hourly: { time: [1_774_744_200], visibility: [null], dew_point_2m: [null] },
  daily: {
    time: [1_774_652_400],
    temperature_2m_min: [4],
    temperature_2m_max: [14],
    precipitation_sum: [0],
    precipitation_probability_max: [0],
    weather_code: [3],
    sunrise: [1_774_674_660],
    sunset: [1_774_719_480],
    uv_index_max: [3],
  },
} satisfies OpenMeteoForecastResponse;

export const location = {
  latitude: 47.5,
  longitude: 19,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
};

export const airQuality = {
  latitude: 47.5,
  longitude: 19,
  timezone: 'Europe/Budapest',
  current_units: {
    time: 'unixtime',
    interval: 'seconds',
    european_aqi: 'EAQI',
    pm2_5: 'μg/m³',
    pm10: 'μg/m³',
    nitrogen_dioxide: 'μg/m³',
    ozone: 'μg/m³',
  },
  current: {
    time: 1_774_742_400,
    interval: 3600,
    european_aqi: 46,
    pm2_5: 24.7,
    pm10: 28.6,
    nitrogen_dioxide: 22.6,
    ozone: 40,
  },
} satisfies OpenMeteoAirQualityResponse;

/**
 * A client whose air quality request answers from the fixture, so forecast-focused tests never
 * reach the network. Spy on fetchForecast or fetchAirQuality to control either request.
 */
export function fixtureClient(response: OpenMeteoAirQualityResponse = airQuality): OpenMeteoClient {
  const client = new OpenMeteoClient();

  client.fetchAirQuality = async () => response;

  return client;
}
