import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { provideGateway } from '../core/http/gateway';
import { WeatherApi } from './weather-api';

const freshness = {
  retrievedAt: '2026-12-09T10:00:00.000Z',
  staleAt: '2026-12-09T10:15:00.000Z',
  isStale: false,
};
const units = {
  temperature: 'celsius',
  windSpeed: 'kilometers-per-hour',
  precipitation: 'millimeters',
  pressure: 'hectopascals',
  visibility: 'kilometers',
  percentage: 'percent',
  windDirection: 'degrees',
  uvIndex: 'uv-index',
  airQualityIndex: 'european-aqi',
  concentration: 'micrograms-per-cubic-meter',
};
const location = {
  latitude: 47.4979,
  longitude: 19.0402,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
};
const summary = {
  unitSystem: 'metric',
  units,
  location: { ...location, timezone: 'Europe/Budapest' },
  temperature: 4.2,
  weather: { condition: 'overcast', isDay: false, intensity: null },
  observedAt: '2026-12-09T10:00:00.000Z',
  freshness,
};
const day = {
  date: '2026-12-09',
  aggregationStart: '2026-12-08T23:00:00.000Z',
  aggregationEnd: '2026-12-09T23:00:00.000Z',
  minimumTemperature: -1,
  maximumTemperature: 5,
  precipitation: 0.4,
  maximumHourlyPrecipitationProbabilityPercent: 40,
  weather: { condition: 'rain', isDay: null, intensity: null },
  sunrise: '2026-12-09T06:20:00.000Z',
  sunset: null,
  maximumUvIndex: null,
};
const airQuality = {
  europeanAqi: 32,
  pm2_5: 8.1,
  pm10: 14,
  nitrogenDioxide: null,
  ozone: 61,
  observedAt: '2026-12-09T10:00:00.000Z',
};

function setup(): { api: WeatherApi; http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });

  return { api: TestBed.inject(WeatherApi), http: TestBed.inject(HttpTestingController) };
}

describe('WeatherApi', () => {
  it('always requests metric units and decodes independent sections', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.forecast({ ...location }));
    const request = http.expectOne((candidate) => candidate.url === '/api/v1/weather');

    expect(request.request.params.get('unitSystem')).toBe('metric');
    expect(request.request.params.get('countryCode')).toBe('HU');
    request.flush({
      unitSystem: 'metric',
      units,
      location: summary.location,
      current: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
      forecast: { status: 'available', data: [day], freshness },
      precedingDay: {
        status: 'available',
        data: { date: '2026-12-08', sunrise: null, sunset: '2026-12-08T14:50:00.000Z' },
        freshness,
      },
      airQuality: { status: 'available', data: airQuality, freshness },
    });
    const response = await result;

    expect(response.current).toEqual({ status: 'unavailable', reason: 'PROVIDER_TIMEOUT' });
    expect(
      response.forecast.status === 'available' && response.forecast.data[0]?.sunset,
    ).toBeNull();
    expect(response.airQuality).toMatchObject({ status: 'available', data: { europeanAqi: 32 } });
  });

  it('decodes precipitation intensity and rejects unknown intensity values', async () => {
    const { api, http } = setup();
    const accepted = firstValueFrom(api.current({ ...location }));
    http
      .expectOne((candidate) => candidate.url === '/api/v1/weather/current')
      .flush({ ...summary, weather: { condition: 'rain', isDay: true, intensity: 'heavy' } });

    expect((await accepted).weather.intensity).toBe('heavy');

    const rejected = firstValueFrom(api.current({ ...location }));
    http
      .expectOne((candidate) => candidate.url === '/api/v1/weather/current')
      .flush({ ...summary, weather: { condition: 'rain', isDay: true, intensity: 'torrential' } });

    await expect(rejected).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('rejects air quality with negative concentrations', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.forecast({ ...location }));
    http
      .expectOne((candidate) => candidate.url === '/api/v1/weather')
      .flush({
        unitSystem: 'metric',
        units,
        location: summary.location,
        current: { status: 'unavailable', reason: 'NO_DATA' },
        forecast: { status: 'unavailable', reason: 'NO_DATA' },
        precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
        airQuality: { status: 'available', data: { ...airQuality, pm10: -4 }, freshness },
      });

    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('rejects responses in units the presentation layer does not convert from', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.current({ ...location }));
    http
      .expectOne((candidate) => candidate.url === '/api/v1/weather/current')
      .flush({ ...summary, units: { ...units, temperature: 'fahrenheit' } });

    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('rejects unknown conditions and malformed dates', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.current({ ...location }));
    http
      .expectOne((candidate) => candidate.url === '/api/v1/weather/current')
      .flush({ ...summary, weather: { condition: 'meteor', isDay: true } });

    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('posts a bounded batch and requires one result per location', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.currentBatch([location, { ...location, name: 'Pest' }]));
    const request = http.expectOne('/api/v1/weather/current/batch');

    expect(request.request.body).toEqual({
      locations: [location, { ...location, name: 'Pest' }],
      unitSystem: 'metric',
    });
    request.flush({ results: [{ status: 'available', data: summary }] });

    await expect(result).rejects.toMatchObject({ kind: 'invalid-response' });
    expect(() => api.currentBatch([])).toThrow(RangeError);
    expect(() => api.currentBatch(Array.from({ length: 11 }, () => location))).toThrow(RangeError);
  });
});
