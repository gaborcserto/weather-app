import { mapWmoWeatherCode } from './weather-condition';

describe('mapWmoWeatherCode', () => {
  it.each([
    [0, 'clear'],
    [2, 'partly-cloudy'],
    [3, 'overcast'],
    [45, 'fog'],
    [56, 'freezing-drizzle'],
    [65, 'rain'],
    [67, 'freezing-rain'],
    [77, 'snow'],
    [85, 'snow-showers'],
    [82, 'rain-showers'],
    [96, 'thunderstorm'],
    [99, 'thunderstorm-hail'],
  ] as const)('maps WMO code %i to %s', (code, condition) => {
    expect(mapWmoWeatherCode(code, false)).toEqual({ condition, isDay: false, providerCode: code });
  });

  it('preserves unknown and unavailable code and day state', () => {
    expect(mapWmoWeatherCode(123, null)).toEqual({
      condition: 'unknown',
      isDay: null,
      providerCode: 123,
    });
    expect(mapWmoWeatherCode(null, null)).toEqual({
      condition: 'unknown',
      isDay: null,
      providerCode: null,
    });
  });
});
