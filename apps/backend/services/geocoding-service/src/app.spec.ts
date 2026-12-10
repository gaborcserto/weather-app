import { NestFactory } from '@nestjs/core';
import { expect, it, vi } from 'vitest';

import { AppController, AppModule } from './app.module';
import { GeocodingService } from './geocoding/geocoding.service';
import { OpenMeteoGeocodingClient } from './integrations/open-meteo/open-meteo.client';

it('identifies the geocoding service', () => {
  expect(new AppController().ping({ requestId: 'test-id' })).toEqual({ service: 'geocoding' });
});

it('wires the production provider into the geocoding service', async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });

  try {
    const client = app.get(OpenMeteoGeocodingClient);
    const search = vi.spyOn(client, 'search').mockResolvedValue([]);
    const service = app.get(GeocodingService);

    const result = await service.search({
      requestId: 'test',
      query: 'Pecs',
      language: 'en',
      limit: 5,
    });

    expect(result.locations).toEqual([]);
    expect(search).toHaveBeenCalledWith('Pecs', 'en', 5, expect.any(AbortSignal));
  } finally {
    vi.restoreAllMocks();
    await app.close();
  }
});
