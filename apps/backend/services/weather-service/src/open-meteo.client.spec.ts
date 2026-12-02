import { OpenMeteoClient, OpenMeteoProviderError } from './open-meteo.client';

const validPayload = {
  timezone: 'Europe/Budapest',
  current: { time: 1796176800, temperature_2m: null, weather_code: 0 },
  hourly: { time: [1796176800], visibility: [null], dew_point_2m: [null] },
  daily: { time: ['2026-12-02'], sunrise: ['2026-12-02T07:11'], sunset: ['2026-12-02T15:54'] },
};

describe('OpenMeteoClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('builds a 14-day canonical-unit request and preserves nullable provider data', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response(JSON.stringify(validPayload)));
    global.fetch = fetchMock;
    const result = await new OpenMeteoClient({
      baseUrl: 'https://weather.test/forecast',
      timeoutMs: 1000,
    }).fetchForecast(47.5, 19.0);
    const url = new URL(fetchMock.mock.calls[0][0] as string);

    expect(url.searchParams.get('forecast_days')).toBe('14');
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('timeformat')).toBe('unixtime');
    expect(url.searchParams.get('temperature_unit')).toBe('celsius');
    expect(url.searchParams.get('current')).toContain('wind_gusts_10m');
    expect(url.searchParams.get('hourly')).toBe('visibility,dew_point_2m');
    expect(url.searchParams.get('daily')).toContain('sunrise');
    expect(result.current.temperature_2m).toBeNull();
  });

  it.each([
    [91, 0],
    [0, -181],
    [Number.NaN, 0],
  ])('rejects invalid coordinates before fetch (%s, %s)', async (lat, lon) => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    await expect(new OpenMeteoClient().fetchForecast(lat, lon)).rejects.toBeInstanceOf(
      OpenMeteoProviderError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 429, 503])('maps HTTP %i to a safe provider error', async (status) => {
    global.fetch = jest.fn().mockResolvedValue(new Response('secret provider detail', { status }));
    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status,
      message: 'Weather provider returned an unsuccessful response',
    });
  });

  it('handles malformed JSON and incomplete structures', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response('{bad'));
    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
    global.fetch = jest.fn().mockResolvedValue(new Response('{}'));
    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('maps network failures and aborts timed out requests', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('private network detail'));
    await expect(new OpenMeteoClient().fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: 'Weather provider request failed',
    });

    global.fetch = jest.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          (init?.signal as AbortSignal).addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );
    await expect(new OpenMeteoClient({ timeoutMs: 5 }).fetchForecast(1, 2)).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });
});
