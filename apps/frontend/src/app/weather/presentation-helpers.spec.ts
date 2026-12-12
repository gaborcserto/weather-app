import { describe, expect, it } from 'vitest';

import { formatLocalTime, localTimeReading } from '../core/clock';
import { machineNumber } from '../core/machine-readable';
import { celsiusTo, formatTemperature, temperatureReading } from './temperature';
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

describe('machine-readable values', () => {
  it('rounds as displayed without grouping, locale separators or a negative zero', () => {
    expect(machineNumber(12_345.64, 1)).toBe('12345.6');
    expect(machineNumber(1013.4)).toBe('1013');
    expect(machineNumber(2.5)).toBe('3');
    expect(machineNumber(-0.04, 1)).toBe('0');
  });

  it('pairs a displayed temperature with its whole degrees in the selected unit', () => {
    expect(temperatureReading(-2.6, 'c', 'hu')).toEqual({ text: '-3°', value: '-3' });
    expect(temperatureReading(-0.4, 'c', 'en')).toEqual({ text: '0°', value: '0' });
    expect(temperatureReading(20, 'f', 'en')).toEqual({ text: '68°', value: '68' });
    expect(temperatureReading(null, 'c', 'en')).toBeNull();
    expect(temperatureReading(Number.NaN, 'c', 'en')).toBeNull();
  });

  it('pairs a local time with its instant and keeps an unknown zone unavailable', () => {
    const instant = Date.UTC(2026, 6, 1, 12, 5);

    expect(localTimeReading(instant, 'Europe/Budapest', 'hu')).toEqual({
      text: '14:05',
      datetime: '2026-07-01T12:05:00.000Z',
    });
    expect(localTimeReading(instant, 'Not/AZone', 'en')).toBeNull();
    expect(localTimeReading(instant, null, 'en')).toBeNull();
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
