import { afterEach, describe, expect, it, vi } from 'vitest';

import { OpenMeteoGeocodingClient } from './open-meteo.client';

describe('OpenMeteoGeocodingClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('normalizes locations and sends the requested language', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 1,
              name: 'Budapest',
              latitude: 47.5,
              longitude: 19,
              country_code: 'HU',
              timezone: 'Europe/Budapest',
              admin1: 'Budapest',
              admin2: '',
              admin3: 'District',
            },
          ],
        }),
      ),
    );

    global.fetch = fetchMock;

    const result = await new OpenMeteoGeocodingClient().search('Budapest', 'hu', 10);
    expect(result).toEqual([
      {
        id: 1,
        latitude: 47.5,
        longitude: 19,
        administrativeAreas: ['Budapest', 'District'],
        name: 'Budapest',
        countryCode: 'HU',
        timezone: 'Europe/Budapest',
        country: null,
      },
    ]);

    const url = fetchMock.mock.calls[0]?.[0];
    expect(url).toBeInstanceOf(URL);
    expect(String(url)).toContain('language=hu');
  });

  it('treats omitted results as an empty search', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ generationtime_ms: 1 })));

    await expect(new OpenMeteoGeocodingClient().search('unknown', 'en', 10)).resolves.toEqual([]);
  });

  it.each([
    JSON.stringify({ results: null }),
    JSON.stringify({ results: [{ name: 'Bad', latitude: 0, longitude: 0, timezone: '+01:00' }] }),
    JSON.stringify({ results: [{ name: 'Bad', latitude: 0, longitude: 0, admin1: 42 }] }),
    JSON.stringify({ error: true, reason: 'invalid' }),
    JSON.stringify({ results: [{ id: 1, name: 'Bad', latitude: 91, longitude: 0 }] }),
    JSON.stringify({ results: [{ id: 0, name: 'Bad', latitude: 0, longitude: 0 }] }),
    JSON.stringify({ results: [{ id: '1', name: 'Bad', latitude: 0, longitude: 0 }] }),
    JSON.stringify({
      results: [{ id: 1, name: 'Bad', latitude: 0, longitude: 0, timezone: 'invalid' }],
    }),
    'x'.repeat(128 * 1024 + 1),
  ])('rejects invalid or oversized provider responses', async (body) => {
    global.fetch = vi.fn().mockResolvedValue(new Response(body));

    await expect(new OpenMeteoGeocodingClient().search('abc', 'en', 10)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('rejects redirects without following them', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(null, { status: 302, headers: { location: 'https://example.com' } }),
      );

    global.fetch = fetchMock;

    await expect(new OpenMeteoGeocodingClient().search('abc', 'en', 10)).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status: 302,
    });

    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
  });

  it('passes the provider rate-limit delay to the caller', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429, headers: { 'Retry-After': '120' } }));

    await expect(new OpenMeteoGeocodingClient().search('abc', 'en', 10)).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status: 429,
      retryAfterMs: 120_000,
    });
  });

  describe('get', () => {
    const vienna = {
      id: 2761369,
      name: 'Bécs',
      latitude: 48.20849,
      longitude: 16.37208,
      country_code: 'AT',
      country: 'Ausztria',
      timezone: 'Europe/Vienna',
      admin1: 'Wien',
    };

    it('looks up one location by ID in the requested language', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(JSON.stringify(vienna)));
      global.fetch = fetchMock;

      await expect(new OpenMeteoGeocodingClient().get(2761369, 'hu')).resolves.toEqual({
        id: 2761369,
        name: 'Bécs',
        latitude: 48.20849,
        longitude: 16.37208,
        country: 'Ausztria',
        countryCode: 'AT',
        timezone: 'Europe/Vienna',
        administrativeAreas: ['Wien'],
      });

      const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
      expect(url.origin + url.pathname).toBe('https://geocoding-api.open-meteo.com/v1/get');
      expect(url.searchParams.get('id')).toBe('2761369');
      expect(url.searchParams.get('language')).toBe('hu');
      expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
    });

    it('treats the provider unknown-ID answer as no location', async () => {
      global.fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: true, reason: 'Location ID not found.' }), {
          status: 400,
        }),
      );

      await expect(new OpenMeteoGeocodingClient().get(999999999, 'en')).resolves.toBeNull();
    });

    it.each([
      ['another ID', { ...vienna, id: 1 }],
      ['a missing ID', { ...vienna, id: undefined }],
      ['invalid coordinates', { ...vienna, latitude: 91 }],
      ['an error payload', { error: true, reason: 'invalid' }],
    ])('rejects a response with %s', async (_case, body) => {
      global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));

      await expect(new OpenMeteoGeocodingClient().get(2761369, 'en')).rejects.toMatchObject({
        code: 'INVALID_RESPONSE',
      });
    });

    it('keeps server failures as transport errors', async () => {
      global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));

      await expect(new OpenMeteoGeocodingClient().get(2761369, 'en')).rejects.toMatchObject({
        code: 'HTTP_ERROR',
        status: 503,
      });
    });
  });
});
