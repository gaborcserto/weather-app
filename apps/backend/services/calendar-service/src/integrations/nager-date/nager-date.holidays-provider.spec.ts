import { afterEach, describe, expect, it, vi } from 'vitest';

import { InvalidPublicHolidaysRequestError } from '@weather-news/contracts';

import { NagerDateHolidaysProvider } from './nager-date.holidays-provider';

// Based on the v4 documentation example, not a live capture.
const documentedHoliday = {
  date: '2026-01-01',
  name: "New Year's Day",
  countryCode: 'US',
  nationalHoliday: true,
  subdivisionCodes: null,
  holidayTypes: ['Public'],
};

const country = 'US';
const year = '2026';

describe('Nager.Date Community v4 holidays', () => {
  afterEach(() => vi.restoreAllMocks());

  function respond(payload: unknown, status = 200) {
    return vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(payload), { status }));
  }

  it('uses the v4 annual endpoint and preserves the documented English name', async () => {
    const fetch = respond([documentedHoliday]);
    const result = await new NagerDateHolidaysProvider().lookup(country, year);

    expect(result).toEqual({
      supported: true,
      holidays: [{ date: '2026-01-01', localName: null, englishName: "New Year's Day" }],
    });
    expect(String(fetch.mock.calls[0][0])).toBe(
      'https://nagerholidays.com/api/v4/Holidays/US/2026',
    );
  });

  it('excludes regional holidays and other categories but retains other dates', async () => {
    respond([
      { ...documentedHoliday, nationalHoliday: false, subdivisionCodes: ['US-CA'] },
      { ...documentedHoliday, holidayTypes: ['Bank'] },
      { ...documentedHoliday, date: '2026-01-02' },
    ]);

    await expect(new NagerDateHolidaysProvider().lookup(country, year)).resolves.toEqual({
      supported: true,
      holidays: [{ date: '2026-01-02', localName: null, englishName: "New Year's Day" }],
    });
  });

  it('accepts an empty annual list', async () => {
    respond([]);

    await expect(new NagerDateHolidaysProvider().lookup(country, year)).resolves.toEqual({
      supported: true,
      holidays: [],
    });
  });

  it.each([
    [{}],
    [[null]],
    [[{ ...documentedHoliday, countryCode: 'HU' }]],
    [[{ ...documentedHoliday, date: '2027-01-01' }]],
    [[{ ...documentedHoliday, date: '2026-02-30' }]],
    [[{ ...documentedHoliday, holidayTypes: ['FutureType'] }]],
    [[{ ...documentedHoliday, subdivisionCodes: ['HU-BU'] }]],
  ])('rejects malformed or inconsistent payload %#', async (payload) => {
    respond(payload);

    await expect(new NagerDateHolidaysProvider().lookup(country, year)).rejects.toMatchObject({
      reason: 'PROVIDER_INVALID_RESPONSE',
    });
  });

  it('treats ambiguous 404 as a provider failure', async () => {
    respond({}, 404);

    await expect(new NagerDateHolidaysProvider().lookup(country, year)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
  });

  it('translates provider failures', async () => {
    respond({}, 503);

    await expect(new NagerDateHolidaysProvider().lookup(country, year)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
  });

  it('translates network failures', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    await expect(new NagerDateHolidaysProvider().lookup(country, year)).rejects.toMatchObject({
      reason: 'PROVIDER_UNAVAILABLE',
    });
  });

  it('translates a provider timeout', async () => {
    vi.useFakeTimers();

    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      );

      const result = new NagerDateHolidaysProvider().lookup(country, year);
      const assertion = expect(result).rejects.toMatchObject({ reason: 'PROVIDER_TIMEOUT' });
      await vi.advanceTimersByTimeAsync(2500);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects invalid requests before contacting the provider', async () => {
    const fetch = respond([]);

    await expect(new NagerDateHolidaysProvider().lookup('US', '0000')).rejects.toBeInstanceOf(
      InvalidPublicHolidaysRequestError,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
