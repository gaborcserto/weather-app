import { describe, expect, it } from 'vitest';

import { formatLocalTime } from '../core/clock';
import { celsiusTo, formatTemperature } from './temperature';
import { weatherIcon } from './weather-icon';

describe('temperature presentation', () => {
  it('converts only for Fahrenheit and keeps missing values missing', () => {
    expect(celsiusTo('c', 20)).toBe(20);
    expect(celsiusTo('f', 20)).toBe(68);
    expect(formatTemperature(-0.4, 'c', 'en')).toBe('0°');
    expect(formatTemperature(-3, 'f', 'en')).toBe('27°');
    expect(formatTemperature(0, 'c', 'hu')).toBe('0°');
    expect(formatTemperature(null, 'f', 'en')).toBeNull();
  });
});

describe('weather icons', () => {
  it.each([
    ['clear', false, 'clear-night'],
    ['clear', null, 'clear-day'],
    ['partly-cloudy', false, 'partly-cloudy-night'],
    ['freezing-rain', true, 'sleet'],
    ['snow-showers', true, 'snow'],
    ['thunderstorm-hail', false, 'thunderstorms'],
    ['unknown', true, 'overcast'],
  ] as const)('maps %s (day %s) to %s', (condition, isDay, icon) => {
    expect(weatherIcon(condition, isDay)).toBe(icon);
  });
});

describe('local time', () => {
  it('formats in the location zone and refuses to guess an unknown zone', () => {
    const instant = Date.UTC(2026, 6, 1, 12, 5);

    expect(formatLocalTime(instant, 'Europe/Budapest', 'en')).toBe('14:05');
    expect(formatLocalTime(instant, 'America/New_York', 'hu')).toBe('08:05');
    expect(formatLocalTime(instant, null, 'en')).toBeNull();
    expect(formatLocalTime(instant, 'Not/AZone', 'en')).toBeNull();
  });
});
