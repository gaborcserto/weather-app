import { afterEach, describe, expect, it, vi } from 'vitest';

import { OpenMeteoClient, OpenMeteoProviderError } from './open-meteo.client';

const validPayload = {
  latitude: 47.5,
  longitude: 19,
  timezone: 'Europe/Budapest',
  current: { time: 1796176800, temperature_2m: null, weather_code: 0 },
  hourly: { time: [1796176800], visibility: [null], dew_point_2m: [null] },
  daily: { time: ['2026-12-02'], sunrise: ['2026-12-02T07:11'], sunset: ['2026-12-02T15:54'] },
};

describe('OpenMeteoClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('builds a 14-day canonical-unit request and preserves nullable provider data', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(validPayload)));
    global.fetch = fetchMock;
    const result = await new OpenMeteoClient({
      baseUrl: 'https://weather.test/forecast',
      timeoutMs: 1000,
    }).fetchForecast(47.5, 19.0);
    const request = fetchMock.mock.calls[0]?.[0];

    expect(request).toBeInstanceOf(URL);

    if (!(request instanceof URL)) {
      throw new Error('Expected a URL request');
    }

    expect(request.searchParams.get('forecast_days')).toBe('14');
    expect(request.searchParams.get('timezone')).toBe('auto');
    expect(request.searchParams.get('timeformat')).toBe('unixtime');
    expect(request.searchParams.get('temperature_unit')).toBe('celsius');
    expect(request.searchParams.get('wind_speed_unit')).toBe('kmh');
    expect(request.searchParams.get('precipitation_unit')).toBe('mm');
    expect(request.searchParams.get('current')).toContain('wind_gusts_10m');
    expect(request.searchParams.get('current')).toContain('uv_index');
    expect(request.searchParams.get('hourly')).toBe('visibility,dew_point_2m,pressure_msl');
    expect(request.searchParams.get('past_hours')).toBe('6');
    expect(request.searchParams.get('forecast_hours')).toBe('1');
    expect(request.searchParams.get('daily')).toContain('sunrise');
    // One past day is part of the same request; it adds no provider call.
    expect(request.searchParams.get('past_days')).toBe('1');
    expect(result.current).toEqual(validPayload.current);
  });

  it('requests provider-native imperial units', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(validPayload)));
    global.fetch = fetchMock;

    await new OpenMeteoClient().fetchForecast(47.5, 19, undefined, 'imperial');

    const url = fetchMock.mock.calls[0]?.[0];

    expect(url).toBeInstanceOf(URL);

    if (!(url instanceof URL)) {
      throw new Error('Expected a URL request');
    }

    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
    expect(url.searchParams.get('wind_speed_unit')).toBe('mph');
    expect(url.searchParams.get('precipitation_unit')).toBe('inch');
  });

  it.each([
    [91, 0],
    [0, -181],
    [Number.NaN, 0],
  ])('rejects invalid coordinates before fetch (%s, %s)', async (lat, lon) => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    await expect(new OpenMeteoClient().fetchForecast(lat, lon)).rejects.toBeInstanceOf(
      OpenMeteoProviderError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects redirects and carries Retry-After without following them', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429, headers: { 'Retry-After': '60' } }));

    global.fetch = fetchMock;

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      status: 429,
      retryAfterMs: 60_000,
    });
    expect(fetchMock.mock.calls[0][1].redirect).toBe('manual');

    fetchMock.mockResolvedValue(
      new Response(null, { status: 302, headers: { Location: 'https://other.test' } }),
    );

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({ status: 302 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('propagates cancellation to the provider fetch', async () => {
    const controller = new AbortController();
    let fetchSignal: AbortSignal | null | undefined;
    global.fetch = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          fetchSignal = init?.signal;
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const request = new OpenMeteoClient().fetchForecast(1, 2, controller.signal);
    controller.abort();

    await expect(request).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(fetchSignal?.aborted).toBe(true);
  });

  it.each([400, 429, 503])('maps HTTP %i to a safe provider error', async (status) => {
    global.fetch = vi.fn().mockResolvedValue(new Response('secret provider detail', { status }));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status,
      message: 'Weather provider returned an unsuccessful response',
    });
  });

  it('handles malformed JSON and incomplete structures', async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response('{bad'));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });

    global.fetch = vi.fn().mockResolvedValue(new Response('{}'));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it.each([
    [null],
    [[]],
    ['invalid'],
    [{}],
    [{ ...validPayload, latitude: null }],
    [{ ...validPayload, latitude: 91 }],
    [{ ...validPayload, longitude: -181 }],
    [{ ...validPayload, longitude: '19' }],
    [{ ...validPayload, timezone: null }],
    [{ ...validPayload, timezone: '' }],
    [{ ...validPayload, timezone: '+01:00' }],
    [{ ...validPayload, timezone: 'Not/A_Zone' }],
    [{ ...validPayload, error: true, reason: 'private' }],
  ])('rejects invalid shared response metadata: %o', async (payload) => {
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      message: 'Weather provider response is incomplete or invalid',
    });
  });

  it('passes malformed current and hourly sections to section validation', async () => {
    const payload = { ...validPayload, current: null, hourly: null };
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).resolves.toMatchObject({
      current: null,
      hourly: null,
      daily: validPayload.daily,
    });
  });

  it('passes malformed daily data to forecast section validation', async () => {
    const payload = { ...validPayload, daily: null };
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).resolves.toMatchObject({
      current: validPayload.current,
      daily: null,
    });
  });

  it('rejects an oversized provider response', async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response('x'.repeat(1024 * 1024 + 1)));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('maps network failures and aborts timed out requests', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('private network detail'));

    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: 'Weather provider request failed',
    });

    global.fetch = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    await expect(new OpenMeteoClient({ timeoutMs: 5 }).fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });

  it('requests current air quality from the configured endpoint', async () => {
    const payload = { latitude: 47.5, longitude: 19, timezone: 'Europe/Budapest', current: {} };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(payload)));
    global.fetch = fetchMock;

    await expect(
      new OpenMeteoClient({ airQualityBaseUrl: 'https://air.test/aq' }).fetchAirQuality(47.5, 19),
    ).resolves.toEqual(payload);

    const request = fetchMock.mock.calls[0]?.[0];

    if (!(request instanceof URL)) {
      throw new Error('Expected a URL request');
    }

    expect(request.origin + request.pathname).toBe('https://air.test/aq');
    expect(request.searchParams.get('current')).toBe(
      'european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone',
    );
    expect(request.searchParams.get('timeformat')).toBe('unixtime');
  });

  it('rejects invalid air quality coordinates and responses', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    global.fetch = fetchMock;

    await expect(new OpenMeteoClient().fetchAirQuality(95, 0)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: true, reason: 'detail' })));

    await expect(new OpenMeteoClient().fetchAirQuality(1, 2)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      message: 'Air quality provider response is incomplete or invalid',
    });
  });
});
