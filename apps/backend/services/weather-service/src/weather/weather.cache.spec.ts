import { response } from './weather.test-fixture';
import { WeatherCache } from './weather.cache';

describe('WeatherCache', () => {
  it('distinguishes missing, fresh and expired entries while retaining then cleaning expired data', () => {
    let now = 100;
    const cache = new WeatherCache(10, 30, 2, () => now);

    expect(cache.get('budapest').status).toBe('missing');

    cache.set('budapest', response);

    expect(cache.get('budapest')).toMatchObject({ status: 'fresh', value: response });

    now = 110;
    expect(cache.get('budapest')).toMatchObject({ status: 'expired', value: response });

    now = 130;
    expect(cache.get('budapest').status).toBe('missing');
  });

  it('evicts the least recently used entry at capacity', () => {
    const cache = new WeatherCache(100, 200, 2, () => 1);

    cache.set('a', response);
    cache.set('b', response);
    cache.get('a');
    cache.set('c', response);

    expect(cache.get('b').status).toBe('missing');
    expect(cache.get('a').status).toBe('fresh');
    expect(cache.get('c').status).toBe('fresh');
  });

  it('keeps section expiry and retention independent across repeated partial updates', () => {
    let now = 100;
    const cache = new WeatherCache(10, 30, 2, () => now);
    const failedForecast = { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' } as const;
    cache.set('a', response);

    now = 110;
    cache.set('a', { ...response, forecast: failedForecast });
    expect(cache.get('a')).toMatchObject({
      status: 'expired',
      value: { forecast: response.forecast },
    });

    now = 129;
    cache.set('a', { ...response, forecast: failedForecast });
    expect(cache.get('a')).toMatchObject({ value: { forecast: response.forecast } });

    now = 130;
    expect(cache.get('a')).toMatchObject({
      status: 'expired',
      value: { forecast: { status: 'unavailable' } },
    });
  });
});
