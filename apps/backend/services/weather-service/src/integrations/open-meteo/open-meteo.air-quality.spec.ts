import { describe, expect, it } from 'vitest';

import { normalizeAirQuality } from './open-meteo.air-quality';
import { airQuality } from './open-meteo.integration-fixture';
import type { OpenMeteoAirQualityResponse } from './open-meteo.types';

const retrieval = { retrievedAt: '2026-03-28T12:00:00Z', freshnessMs: 900_000 };

function normalize(provider: OpenMeteoAirQualityResponse) {
  return normalizeAirQuality({ provider, ...retrieval });
}

describe('normalizeAirQuality', () => {
  it('maps the European AQI and pollutant concentrations with freshness', () => {
    expect(normalize(airQuality)).toEqual({
      status: 'available',
      data: {
        europeanAqi: 46,
        pm2_5: 24.7,
        pm10: 28.6,
        nitrogenDioxide: 22.6,
        ozone: 40,
        observedAt: '2026-03-29T00:00:00.000Z',
      },
      freshness: {
        retrievedAt: '2026-03-28T12:00:00.000Z',
        staleAt: '2026-03-28T12:15:00.000Z',
        isStale: false,
      },
    });
  });

  it('keeps missing pollutants null and keeps a real zero', () => {
    const result = normalize({
      ...airQuality,
      current: { time: airQuality.current.time, european_aqi: 0, ozone: null },
    });

    expect(result).toMatchObject({
      status: 'available',
      data: { europeanAqi: 0, pm2_5: null, pm10: null, nitrogenDioxide: null, ozone: null },
    });
  });

  it('reports a response without any measurement as NO_DATA', () => {
    expect(normalize({ ...airQuality, current: { time: airQuality.current.time } })).toEqual({
      status: 'unavailable',
      reason: 'NO_DATA',
    });
  });

  it.each([
    ['a negative index', { european_aqi: -1 }],
    ['a non-numeric concentration', { pm10: '12' }],
    ['an implausible index', { european_aqi: 5000 }],
  ])('rejects %s', (_label, change) => {
    expect(normalize({ ...airQuality, current: { ...airQuality.current, ...change } })).toEqual({
      status: 'unavailable',
      reason: 'PROVIDER_INVALID_RESPONSE',
    });
  });

  it('rejects an incompatible unit, a missing timestamp and missing metadata', () => {
    const invalid = [
      { ...airQuality, current_units: { ...airQuality.current_units, european_aqi: 'USAQI' } },
      { ...airQuality, current_units: { ...airQuality.current_units, pm2_5: 'ppm' } },
      { ...airQuality, current: { ...airQuality.current, time: 'now' } },
      { ...airQuality, current_units: null },
      { ...airQuality, current: [] },
    ];

    for (const provider of invalid) {
      expect(normalize(provider)).toEqual({
        status: 'unavailable',
        reason: 'PROVIDER_INVALID_RESPONSE',
      });
    }
  });
});
