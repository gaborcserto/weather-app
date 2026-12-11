import { expect, it, vi } from 'vitest';

import { OpenMeteoGeocodingClient } from '../integrations/open-meteo/open-meteo.client';
import { OpenMeteoGeocodingProvider } from '../integrations/open-meteo/open-meteo.geocoding-provider';
import { GeocodingService } from './geocoding.service';

it('does not cache malformed provider data and caches the normalized recovery', async () => {
  const fetchMock = vi
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ results: [{ name: 'Bad', latitude: 91, longitude: 0 }] })),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 123,
              name: 'Pecs',
              latitude: 46,
              longitude: 18,
              country_code: 'HU',
              admin1: 'Baranya',
            },
          ],
        }),
      ),
    );

  try {
    const service = new GeocodingService(
      new OpenMeteoGeocodingProvider(new OpenMeteoGeocodingClient()),
    );
    const request = { requestId: 'test', query: 'Pecs', language: 'en' as const, limit: 10 };

    await expect(service.search(request)).rejects.toMatchObject({
      reason: 'PROVIDER_INVALID_RESPONSE',
    });

    const result = await service.search(request);
    expect(result.locations).toEqual([
      {
        id: 123,
        name: 'Pecs',
        latitude: 46,
        longitude: 18,
        country: null,
        countryCode: 'HU',
        timezone: null,
        administrativeAreas: ['Baranya'],
      },
    ]);
    expect(await service.search(request)).toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  } finally {
    vi.restoreAllMocks();
  }
});
