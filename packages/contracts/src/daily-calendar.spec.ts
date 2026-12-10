import { describe, expect, it } from 'vitest';

import {
  InvalidDailyCalendarRequestError,
  validateDailyCalendarRequest,
  type DailyCalendarResponse,
  type DailyHolidaysSection,
  type DailyNamedaysSection,
} from './index';

const freshness = {
  retrievedAt: '2026-01-01T00:00:00.000Z',
  staleAt: '2026-01-02T00:00:00.000Z',
  isStale: false,
};

describe('daily calendar request validation', () => {
  it.each(['2000-02-29', '2024-02-29', '2026-12-31'])('accepts Gregorian date %s', (date) => {
    expect(validateDailyCalendarRequest({ date, countryCode: 'HU' })).toEqual({
      date,
      countryCode: 'HU',
    });
  });

  it.each([
    null,
    { countryCode: 'HU' },
    { date: '1900-02-29', countryCode: 'HU' },
    { date: '0000-01-01', countryCode: 'HU' },
    { date: '2026-04-31', countryCode: 'HU' },
    { date: '2026-01-01', countryCode: 'hu' },
    { date: '2026-01-01', countryCode: ['HU'] },
  ])('rejects invalid input %o with the aggregate validation error', (input) => {
    expect(() => validateDailyCalendarRequest(input)).toThrow(InvalidDailyCalendarRequestError);
  });
});

describe('daily calendar result sections', () => {
  it('represents available names and national holidays together', () => {
    const response: DailyCalendarResponse = {
      date: '2026-01-01',
      countryCode: 'HU',
      namedays: { status: 'available', primary: ['Fruzsina'], secondary: [] },
      holidays: {
        status: 'available',
        holidays: [{ localName: null, englishName: "New Year's Day" }],
        freshness,
      },
    };

    expect(response.namedays).toEqual({
      status: 'available',
      primary: ['Fruzsina'],
      secondary: [],
    });
    expect(response.holidays).toEqual({
      status: 'available',
      holidays: [{ localName: null, englishName: "New Year's Day" }],
      freshness,
    });
  });

  it('represents empty supported sections without treating them as failures', () => {
    const response: DailyCalendarResponse = {
      date: '2026-01-02',
      countryCode: 'HU',
      namedays: { status: 'available', primary: [], secondary: [] },
      holidays: { status: 'available', holidays: [], freshness },
    };

    expect(response.namedays.status).toBe('available');
    expect(response.holidays.status).toBe('available');
  });

  it.each<DailyCalendarResponse>([
    {
      date: '2026-01-01',
      countryCode: 'DE',
      namedays: { status: 'unsupported' },
      holidays: { status: 'available', holidays: [], freshness },
    },
    {
      date: '2026-01-01',
      countryCode: 'HU',
      namedays: { status: 'available', primary: [], secondary: [] },
      holidays: { status: 'unsupported' },
    },
    {
      date: '2026-01-01',
      countryCode: 'HU',
      namedays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
      holidays: { status: 'available', holidays: [], freshness },
    },
    {
      date: '2026-01-01',
      countryCode: 'HU',
      namedays: { status: 'available', primary: ['Fruzsina'], secondary: [] },
      holidays: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    },
    {
      date: '2026-01-01',
      countryCode: 'HU',
      namedays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
      holidays: { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' },
    },
  ])('preserves independent section outcomes', (response) => {
    expect(response).toHaveProperty('namedays.status');
    expect(response).toHaveProperty('holidays.status');
  });

  it('preserves stale holiday freshness alongside an available nameday', () => {
    const response: DailyCalendarResponse = {
      date: '2026-01-02',
      countryCode: 'HU',
      namedays: { status: 'available', primary: [], secondary: [] },
      holidays: { status: 'available', holidays: [], freshness: { ...freshness, isStale: true } },
    };

    expect(response.holidays).toEqual({
      status: 'available',
      holidays: [],
      freshness: { ...freshness, isStale: true },
    });
  });
});

// Type-level checks prevent raw errors and success data on unavailable sections.
const unsafeNamedays: DailyNamedaysSection = {
  status: 'unavailable',
  // @ts-expect-error Unavailable namedays expose a safe reason, not an Error.
  reason: new Error('private'),
};

const invalidHolidays: DailyHolidaysSection = {
  status: 'unavailable',
  reason: 'PROVIDER_TIMEOUT',
  // @ts-expect-error Unavailable holidays cannot carry success data.
  holidays: [],
};

void unsafeNamedays;
void invalidHolidays;
