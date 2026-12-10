import { describe, expect, it } from 'vitest';

import { loadNamedayDataset } from './namedays-data';
import { NamedaysService } from './namedays.service';

const service = new NamedaysService();
const dataset = loadNamedayDataset();

describe('NamedaysService', () => {
  it.each([
    ['2023-02-23', '02-23'],
    ['2023-02-24', '02-24'],
    ['2023-02-25', '02-25'],
    ['2023-02-26', '02-26'],
    ['2023-02-27', '02-27'],
    ['2023-02-28', '02-28'],
    ['2024-02-23', '02-23'],
    ['2024-02-24', '02-29'],
    ['2024-02-25', '02-24'],
    ['2024-02-26', '02-25'],
    ['2024-02-27', '02-26'],
    ['2024-02-28', '02-27'],
    ['2024-02-29', '02-28'],
    ['2024-03-01', '03-01'],
    ['2023-03-01', '03-01'],
  ])('maps %s to %s', (date, key) => {
    expect(service.getNamedays(date, 'HU')).toEqual(dataset[key]);
  });

  it.each([
    '2023-02-29',
    '1900-02-29',
    '2100-02-29',
    '0000-01-01',
    '2024-04-31',
    '2024-00-01',
    '2024-13-01',
    '2024-1-01',
    '2024-01-01T00:00:00Z',
    'abcd',
  ])('rejects invalid date %s', (date) => {
    expect(() => service.getNamedays(date, 'HU')).toThrow('Invalid Gregorian date');
  });

  it('accepts Gregorian century leap years', () => {
    expect(service.getNamedays('2000-02-29', 'HU')).toEqual(dataset['02-28']);
  });

  it('distinguishes unsupported countries from an empty Hungarian day', () => {
    expect(service.getNamedays('2024-01-01', 'DE')).toBeNull();
    expect(service.getNamedays('2024-02-24', 'HU')).toEqual({ primary: [], secondary: [] });
  });

  it('rejects malformed country codes', () => {
    expect(() => service.getNamedays('2024-01-01', 'hu')).toThrow('Invalid country code');
  });

  it('validates the date even for an unsupported country', () => {
    expect(() => service.getNamedays('bad', 'DE')).toThrow('Invalid Gregorian date');
  });

  it('returns independent collections on every call', () => {
    const result = service.getNamedays('2024-01-01', 'HU');

    if (!result || !Array.isArray(result.primary) || !Array.isArray(result.secondary)) {
      throw new Error('Expected mutable Hungarian name arrays');
    }

    result.primary.push('changed');
    result.secondary.push('changed');

    expect(service.getNamedays('2024-01-01', 'HU')).toEqual(dataset['01-01']);
  });

  it.each([2023, 2024, 1900, 2000])('preserves all dataset entries across %s', (year) => {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const dates = Object.keys(dataset).filter((key) => leap || key !== '02-29');
    const results = dates.map((key) => service.getNamedays(`${year}-${key}`, 'HU'));
    const expected = Object.entries(dataset)
      .filter(([key]) => leap || key !== '02-29')
      .map(([, value]) => value);

    expect(results).toHaveLength(leap ? 366 : 365);
    expect(results.map((entry) => JSON.stringify(entry)).sort()).toEqual(
      expected.map((entry) => JSON.stringify(entry)).sort(),
    );

    for (const key of dates.filter((date) => date < '02-24' || date > '02-29')) {
      expect(service.getNamedays(`${year}-${key}`, 'HU')).toEqual(dataset[key]);
    }
  });
});
