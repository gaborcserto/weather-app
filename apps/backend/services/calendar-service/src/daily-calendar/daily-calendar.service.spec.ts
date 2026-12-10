import { NestFactory } from '@nestjs/core';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import {
  InvalidDailyCalendarRequestError,
  type PublicHolidaysResponse,
} from '@weather-news/contracts';

import { AppModule } from '../app.module';
import { HolidaysService } from '../holidays/holidays.service';
import { NamedaysService } from '../namedays/namedays.service';
import { DailyCalendarController } from './daily-calendar.controller';
import { DailyCalendarService } from './daily-calendar.service';

const request = { date: '2024-02-29', countryCode: 'HU' };

const freshness = {
  retrievedAt: '2024-02-01T00:00:00.000Z',
  staleAt: '2024-02-02T00:00:00.000Z',
  isStale: false,
};

const availableHolidays: PublicHolidaysResponse = {
  ...request,
  status: 'available',
  holidays: [{ localName: null, englishName: 'Holiday' }],
  freshness,
};

describe('DailyCalendarService', () => {
  let service: DailyCalendarService;
  let names: MockInstance<NamedaysService['getNamedays']>;
  let holidays: MockInstance<HolidaysService['lookup']>;

  beforeEach(() => {
    const namedaysService = new NamedaysService();
    const holidaysService = new HolidaysService({ lookup: vi.fn() });
    names = vi
      .spyOn(namedaysService, 'getNamedays')
      .mockReturnValue({ primary: ['A'], secondary: ['B'] });
    holidays = vi.spyOn(holidaysService, 'lookup').mockResolvedValue(availableHolidays);
    service = new DailyCalendarService(namedaysService, holidaysService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('delegates the same local date to both services', async () => {
    const result = await service.lookup(request);

    expect(names).toHaveBeenCalledWith('2024-02-29', 'HU');
    expect(holidays).toHaveBeenCalledWith(request);
    expect(result).toEqual({
      ...request,
      namedays: { status: 'available', primary: ['A'], secondary: ['B'] },
      holidays: { status: 'available', holidays: availableHolidays.holidays, freshness },
    });
  });

  it.each(['US', 'GB', 'DE'])(
    'looks up Hungarian name days and %s public holidays for a foreign location',
    async (countryCode) => {
      const foreign = { date: '2026-12-10', countryCode };

      const result = await service.lookup(foreign);

      expect(names).toHaveBeenCalledWith('2026-12-10', 'HU');
      expect(holidays).toHaveBeenCalledWith(foreign);
      expect(result).toMatchObject({
        ...foreign,
        namedays: { status: 'available', primary: ['A'], secondary: ['B'] },
      });
    },
  );

  it('preserves valid empty sections', async () => {
    names.mockReturnValue({ primary: [], secondary: [] });
    holidays.mockResolvedValue({ ...request, status: 'available', holidays: [], freshness });

    const result = await service.lookup(request);

    expect(result).toEqual({
      ...request,
      namedays: { status: 'available', primary: [], secondary: [] },
      holidays: { status: 'available', holidays: [], freshness },
    });
  });

  it('preserves independently unsupported sections', async () => {
    names.mockReturnValue(null);
    holidays.mockResolvedValue({ ...request, status: 'unsupported' });

    expect(await service.lookup(request)).toEqual({
      ...request,
      namedays: { status: 'unsupported' },
      holidays: { status: 'unsupported' },
    });
  });

  it('keeps holidays available when namedays are unsupported', async () => {
    names.mockReturnValue(null);

    const result = await service.lookup(request);

    expect(result.namedays).toEqual({ status: 'unsupported' });
    expect(result.holidays).toEqual({
      status: 'available',
      holidays: availableHolidays.holidays,
      freshness,
    });
  });

  it('keeps namedays available when holidays are unsupported', async () => {
    holidays.mockResolvedValue({ ...request, status: 'unsupported' });

    const result = await service.lookup(request);

    expect(result.namedays).toEqual({ status: 'available', primary: ['A'], secondary: ['B'] });
    expect(result.holidays).toEqual({ status: 'unsupported' });
  });

  it('keeps namedays available when holidays report an expected failure', async () => {
    holidays.mockResolvedValue({ ...request, status: 'unavailable', reason: 'PROVIDER_TIMEOUT' });

    expect(await service.lookup(request)).toEqual({
      ...request,
      namedays: { status: 'available', primary: ['A'], secondary: ['B'] },
      holidays: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    });
  });

  it('keeps holidays available when namedays throw, without exposing error details', async () => {
    names.mockImplementation(() => {
      throw new Error('private namedays detail');
    });

    expect(await service.lookup(request)).toEqual({
      ...request,
      namedays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
      holidays: { status: 'available', holidays: availableHolidays.holidays, freshness },
    });
  });

  it('keeps namedays available when holidays unexpectedly throw', async () => {
    holidays.mockRejectedValue(new Error('private holidays detail'));

    expect(await service.lookup(request)).toEqual({
      ...request,
      namedays: { status: 'available', primary: ['A'], secondary: ['B'] },
      holidays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
    });
  });

  it('returns both safe internal failures when both services throw', async () => {
    names.mockImplementation(() => {
      throw new Error('private namedays detail');
    });

    holidays.mockRejectedValue(new Error('private holidays detail'));

    expect(await service.lookup(request)).toEqual({
      ...request,
      namedays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
      holidays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
    });
  });

  it('retains the original stale holidays freshness', async () => {
    const stale = { ...freshness, isStale: true };
    holidays.mockResolvedValue({ ...request, status: 'available', holidays: [], freshness: stale });

    const result = await service.lookup(request);

    expect(result.holidays).toEqual({ status: 'available', holidays: [], freshness: stale });
  });

  it('rejects invalid requests before calling either service', async () => {
    await expect(service.lookup({ date: '2023-02-29', countryCode: 'HU' })).rejects.toBeInstanceOf(
      InvalidDailyCalendarRequestError,
    );
    expect(names).not.toHaveBeenCalled();
    expect(holidays).not.toHaveBeenCalled();
  });

  it('starts holidays even if synchronous namedays lookup throws', async () => {
    names.mockImplementation(() => {
      throw new Error('failed');
    });

    const result = await service.lookup(request);

    expect(holidays).toHaveBeenCalledWith(request);
    expect(result.holidays.status).toBe('available');
  });

  it('does not wait for holidays before invoking namedays', async () => {
    let release: (response: PublicHolidaysResponse) => void = () => undefined;

    holidays.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const pending = service.lookup(request);
    await Promise.resolve();

    try {
      expect(names).toHaveBeenCalledWith(request.date, 'HU');
      expect(holidays).toHaveBeenCalledWith(request);
    } finally {
      release(availableHolidays);
      await pending;
    }
  });
});

it('registers the aggregate service and TCP controller in the Calendar application module', async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    expect(app.get(DailyCalendarService)).toBeInstanceOf(DailyCalendarService);
    expect(app.get(DailyCalendarController)).toBeInstanceOf(DailyCalendarController);
  } finally {
    await app.close();
  }
});

describe('DailyCalendarService with the Hungarian name-day dataset', () => {
  const holidaysService = new HolidaysService({ lookup: vi.fn() });
  const namedaysService = new NamedaysService();
  const service = new DailyCalendarService(namedaysService, holidaysService);

  beforeEach(() => {
    vi.spyOn(holidaysService, 'lookup').mockImplementation(async (input) => ({
      ...(input as { date: string; countryCode: string }),
      status: 'unsupported',
    }));
  });

  afterEach(() => vi.restoreAllMocks());

  it('gives a foreign location the same name days as a Hungarian one on that date', async () => {
    const [hungary, usa] = await Promise.all([
      service.lookup({ date: '2026-12-10', countryCode: 'HU' }),
      service.lookup({ date: '2026-12-10', countryCode: 'US' }),
    ]);

    expect(usa.namedays).toEqual(hungary.namedays);
    expect(usa.namedays.status).toBe('available');
    expect(usa).toMatchObject({ countryCode: 'US', holidays: { status: 'unsupported' } });
  });

  it('keeps the leap-year shift and the genuinely empty leap day for foreign locations', async () => {
    const leapDay = await service.lookup({ date: '2024-02-24', countryCode: 'GB' });
    const shifted = await service.lookup({ date: '2024-02-25', countryCode: 'GB' });
    const ordinary = await service.lookup({ date: '2023-02-24', countryCode: 'GB' });

    expect(leapDay.namedays).toEqual({ status: 'available', primary: [], secondary: [] });
    expect(shifted.namedays).toEqual(ordinary.namedays);
  });
});
