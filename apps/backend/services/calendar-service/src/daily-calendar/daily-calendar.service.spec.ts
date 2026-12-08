import { NestFactory } from '@nestjs/core';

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
  let names: jest.SpiedFunction<NamedaysService['getNamedays']>;
  let holidays: jest.SpiedFunction<HolidaysService['lookup']>;

  beforeEach(() => {
    const namedaysService = new NamedaysService();
    const holidaysService = new HolidaysService({ lookup: jest.fn() });
    names = jest
      .spyOn(namedaysService, 'getNamedays')
      .mockReturnValue({ primary: ['A'], secondary: ['B'] });
    holidays = jest.spyOn(holidaysService, 'lookup').mockResolvedValue(availableHolidays);
    service = new DailyCalendarService(namedaysService, holidaysService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('delegates the same local date and country to both services', async () => {
    const result = await service.lookup(request);

    expect(names).toHaveBeenCalledWith('2024-02-29', 'HU');
    expect(holidays).toHaveBeenCalledWith(request);
    expect(result).toEqual({
      ...request,
      namedays: { status: 'available', primary: ['A'], secondary: ['B'] },
      holidays: { status: 'available', holidays: availableHolidays.holidays, freshness },
    });
  });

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
      expect(names).toHaveBeenCalledWith(request.date, request.countryCode);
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
