import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WEATHER_UNIT_PROFILES, type WeatherResponse } from '@weather-news/contracts';

import { WeatherController } from './weather.controller';

const response: WeatherResponse = {
  unitSystem: 'metric',
  units: WEATHER_UNIT_PROFILES.metric,
  location: {
    latitude: 47.5,
    longitude: 19,
    name: 'Budapest',
    country: 'Hungary',
    countryCode: 'HU',
    timezone: 'Europe/Budapest',
  },
  current: { status: 'unavailable', reason: 'NO_DATA' },
  forecast: {
    status: 'available',
    data: [],
    freshness: {
      retrievedAt: '2026-01-01T00:00:00Z',
      staleAt: '2026-01-01T00:15:00Z',
      isStale: false,
    },
  },
  precedingDay: { status: 'unavailable', reason: 'NO_DATA' },
  airQuality: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
};
const send = vi.fn().mockReturnValue(of(response));

@Module({
  controllers: [WeatherController],
  providers: [{ provide: 'WEATHER', useValue: { send } }],
})
class TestModule {}

describe('weather HTTP routes', () => {
  it('accepts valid queries and rejects invalid input before sending TCP', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });

    try {
      await app.listen(0, '127.0.0.1');
      const address = app.getHttpServer().address();

      if (!address || typeof address === 'string') {
        throw new Error('Missing server address');
      }

      const url = `http://127.0.0.1:${address.port}/api/v1/weather`;
      const valid = await fetch(
        `${url}?latitude=47.5&longitude=19&name=Budapest&country=Hungary&countryCode=HU`,
        { signal: AbortSignal.timeout(3000) },
      );

      expect(valid.status).toBe(200);
      expect(await valid.json()).toMatchObject({
        current: { status: 'unavailable', reason: 'NO_DATA' },
        forecast: { status: 'available', data: [] },
      });

      const invalid = await fetch(
        `${url}?latitude=91&longitude=19&name=Budapest&country=Hungary&countryCode=HU`,
        { signal: AbortSignal.timeout(3000) },
      );

      expect(invalid.status).toBe(400);
      expect(send).toHaveBeenCalledTimes(1);

      send.mockReturnValueOnce(throwError(() => new Error('provider unavailable')));

      const unavailable = await fetch(
        `${url}?latitude=47.5&longitude=19&name=Budapest&country=Hungary&countryCode=HU`,
        { signal: AbortSignal.timeout(3000) },
      );

      expect(unavailable.status).toBe(503);
    } finally {
      app.getHttpServer().closeAllConnections();
      await app.close();
    }
  }, 20000);
});
