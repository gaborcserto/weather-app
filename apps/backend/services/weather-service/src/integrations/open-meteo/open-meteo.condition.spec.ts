import { describe, expect, it } from 'vitest';

import { mapWmoWeatherCode } from './open-meteo.condition';

describe('mapWmoWeatherCode', () => {
  it.each([
    [0, 'clear', null],
    [2, 'partly-cloudy', null],
    [3, 'overcast', null],
    [45, 'fog', null],
    [51, 'drizzle', 'light'],
    [55, 'drizzle', 'heavy'],
    [56, 'freezing-drizzle', 'light'],
    [61, 'rain', 'light'],
    [63, 'rain', 'moderate'],
    [65, 'rain', 'heavy'],
    [67, 'freezing-rain', 'heavy'],
    [73, 'snow', 'moderate'],
    [77, 'snow', null],
    [85, 'snow-showers', 'light'],
    [82, 'rain-showers', 'heavy'],
    [95, 'thunderstorm', null],
    [96, 'thunderstorm', null],
    [99, 'thunderstorm-hail', null],
  ] as const)('maps WMO code %i to %s with %s intensity', (code, condition, intensity) => {
    expect(mapWmoWeatherCode(code, false)).toEqual({ condition, intensity, isDay: false });
  });

  it('maps unknown and unavailable codes while preserving day state', () => {
    expect(mapWmoWeatherCode(123, null)).toEqual({
      condition: 'unknown',
      intensity: null,
      isDay: null,
    });
    expect(mapWmoWeatherCode(null, true)).toEqual({
      condition: 'unknown',
      intensity: null,
      isDay: true,
    });
  });
});
