import { mapWmoWeatherCode } from './open-meteo.condition';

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
    expect(mapWmoWeatherCode(code, false)).toEqual({ condition, isDay: false });
  });

  it('maps unknown and unavailable codes while preserving day state', () => {
    expect(mapWmoWeatherCode(123, null)).toEqual({
      condition: 'unknown',
      isDay: null,
    });
    expect(mapWmoWeatherCode(null, null)).toEqual({
      condition: 'unknown',
      isDay: null,
    });
  });
});
