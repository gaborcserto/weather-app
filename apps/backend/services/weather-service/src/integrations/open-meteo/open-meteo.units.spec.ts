import { describe, expect, it } from 'vitest';

import { convertPressure, convertVisibility } from './open-meteo.units';

describe('Open-Meteo source unit conversion', () => {
  it('converts meter visibility to kilometers and feet to statute miles without rounding', () => {
    expect(convertVisibility(10_000, 'metric')).toBe(10);
    expect(convertVisibility(5280, 'imperial')).toBe(1);
    expect(convertVisibility(10_000, 'imperial')).toBeCloseTo(1.893939394, 9);
    expect(convertVisibility(null, 'metric')).toBeNull();
  });

  it('preserves metric pressure and converts hectopascals to conventional inches of mercury', () => {
    expect(convertPressure(1013.25, 'metric')).toBe(1013.25);
    expect(convertPressure(1013.25, 'imperial')).toBeCloseTo(29.9213, 3);
    expect(convertPressure(null, 'imperial')).toBeNull();
  });
});
