import { describe, expect, it } from 'vitest';

import {
  InvalidPublicHolidaysRequestError,
  validatePublicHolidaysRequest,
  type PublicHolidaysResponse,
} from './index';

describe('public holidays contract', () => {
  it('accepts a caller-supplied leap day and country', () => {
    expect(validatePublicHolidaysRequest({ date: '2000-02-29', countryCode: 'HU' })).toEqual({
      date: '2000-02-29',
      countryCode: 'HU',
    });
  });

  it.each([
    { date: '1900-02-29', countryCode: 'HU' },
    { date: '2026-04-31', countryCode: 'HU' },
    { date: '2026-01-01', countryCode: 'hu' },
    null,
  ])('rejects invalid requests: %o', (request) => {
    expect(() => validatePublicHolidaysRequest(request)).toThrow(InvalidPublicHolidaysRequestError);
  });

  it('represents an empty successful day separately from unsupported coverage', () => {
    const empty: PublicHolidaysResponse = {
      date: '2026-01-02',
      countryCode: 'HU',
      status: 'available',
      holidays: [],
      freshness: {
        retrievedAt: '2026-01-01T00:00:00Z',
        staleAt: '2026-01-02T00:00:00Z',
        isStale: false,
      },
    };

    const unsupported: PublicHolidaysResponse = {
      date: '2026-01-02',
      countryCode: 'ZZ',
      status: 'unsupported',
    };

    expect(empty.status).toBe('available');
    expect(empty.holidays).toEqual([]);
    expect(unsupported.status).toBe('unsupported');
  });
});
