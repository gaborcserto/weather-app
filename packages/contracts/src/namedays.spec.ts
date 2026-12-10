import { describe, expect, it } from 'vitest';

import { InvalidNamedaysRequestError, validateNamedaysRequest } from './index';

describe('nameday request validation', () => {
  it('accepts a leap-century date and preserves the request values', () => {
    expect(validateNamedaysRequest({ date: '2000-02-29', countryCode: 'HU' })).toEqual({
      date: '2000-02-29',
      countryCode: 'HU',
    });
  });

  it.each([
    ['missing date', { countryCode: 'HU' }],
    ['non-scalar date', { date: ['2024-01-01'], countryCode: 'HU' }],
    ['non-leap century', { date: '1900-02-29', countryCode: 'HU' }],
    ['zero year', { date: '0000-01-01', countryCode: 'HU' }],
    ['invalid day for unsupported country', { date: '2024-04-31', countryCode: 'DE' }],
  ])('rejects %s as an invalid Gregorian date', (_name, input) => {
    expect(() => validateNamedaysRequest(input)).toThrow('Invalid Gregorian date');
  });

  it('validates the date before the country code', () => {
    expect(() => validateNamedaysRequest({ date: '2023-02-29', countryCode: 'hu' })).toThrow(
      'Invalid Gregorian date',
    );
  });

  it('rejects a malformed country after validating the date', () => {
    expect(() => validateNamedaysRequest({ date: '2024-01-01', countryCode: 'hu' })).toThrow(
      InvalidNamedaysRequestError,
    );
    expect(() => validateNamedaysRequest({ date: '2024-01-01', countryCode: 'hu' })).toThrow(
      'Invalid country code',
    );
  });
});
