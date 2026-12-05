import { HolidaysProviderFailure, type HolidaysProvider } from './holidays.provider';
import { HolidaysService } from './holidays.service';

const day = 24 * 60 * 60_000;
const first = { date: '2024-02-29', localName: null, englishName: 'Leap day' };
const second = { date: '2024-02-29', localName: 'Másik', englishName: 'Another' };

describe('HolidaysService', () => {
  const lookup = jest.fn<
    ReturnType<HolidaysProvider['lookup']>,
    Parameters<HolidaysProvider['lookup']>
  >();
  let service: HolidaysService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2024-01-01T00:00:00Z'));
    lookup.mockReset();
    service = new HolidaysService({ lookup });
  });

  afterEach(() => jest.useRealTimers());

  it('reuses an annual response across dates and selects all matches', async () => {
    lookup.mockResolvedValue({ supported: true, holidays: [first, second] });

    const matching = await service.lookup({ date: '2024-02-29', countryCode: 'HU' });
    const empty = await service.lookup({ date: '2024-12-31', countryCode: 'HU' });

    expect(matching).toMatchObject({
      status: 'available',
      holidays: [
        { localName: null, englishName: 'Leap day' },
        { localName: 'Másik', englishName: 'Another' },
      ],
    });
    expect(empty).toMatchObject({ status: 'available', holidays: [] });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith('HU', '2024');
  });

  it('isolates countries and years including the year boundary', async () => {
    lookup.mockResolvedValue({ supported: true, holidays: [] });

    await service.lookup({ date: '2024-12-31', countryCode: 'HU' });
    await service.lookup({ date: '2025-01-01', countryCode: 'HU' });
    await service.lookup({ date: '2025-01-01', countryCode: 'US' });

    expect(lookup.mock.calls).toEqual([
      ['HU', '2024'],
      ['HU', '2025'],
      ['US', '2025'],
    ]);
  });

  it('coalesces concurrent dates within the same year', async () => {
    let complete: (result: Awaited<ReturnType<HolidaysProvider['lookup']>>) => void = () =>
      undefined;

    lookup.mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );

    const a = service.lookup({ date: '2024-02-29', countryCode: 'HU' });
    const b = service.lookup({ date: '2024-03-01', countryCode: 'HU' });

    expect(lookup).toHaveBeenCalledTimes(1);

    complete({ supported: true, holidays: [first] });

    expect(await a).toMatchObject({ holidays: [{ localName: null, englishName: 'Leap day' }] });
    expect(await b).toMatchObject({ holidays: [] });
  });

  it('bounds concurrent provider work and recovers when a slot is released', async () => {
    const previous = process.env.HOLIDAYS_PROVIDER_CONCURRENCY;
    process.env.HOLIDAYS_PROVIDER_CONCURRENCY = '1';

    try {
      service = new HolidaysService({ lookup });

      let complete: (result: Awaited<ReturnType<HolidaysProvider['lookup']>>) => void = () =>
        undefined;

      lookup.mockReturnValueOnce(
        new Promise((resolve) => {
          complete = resolve;
        }),
      );

      const firstRequest = service.lookup({ date: '2024-01-01', countryCode: 'HU' });
      const secondRequest = { date: '2024-01-01', countryCode: 'US' };

      expect(await service.lookup(secondRequest)).toMatchObject({ status: 'unavailable' });

      complete({ supported: true, holidays: [] });
      await firstRequest;
      lookup.mockResolvedValueOnce({ supported: true, holidays: [] });

      expect(await service.lookup(secondRequest)).toMatchObject({ status: 'available' });
      expect(lookup).toHaveBeenCalledTimes(2);
    } finally {
      if (previous === undefined) {
        delete process.env.HOLIDAYS_PROVIDER_CONCURRENCY;
      } else {
        process.env.HOLIDAYS_PROVIDER_CONCURRENCY = previous;
      }
    }
  });

  it('serves retained data, including empty days, on failure with original timestamps', async () => {
    lookup
      .mockResolvedValueOnce({ supported: true, holidays: [first] })
      .mockRejectedValue(new HolidaysProviderFailure('PROVIDER_TIMEOUT'));

    const initial = await service.lookup({ date: '2024-02-29', countryCode: 'HU' });
    jest.advanceTimersByTime(day);
    const stale = await service.lookup({ date: '2024-02-29', countryCode: 'HU' });
    const empty = await service.lookup({ date: '2024-03-01', countryCode: 'HU' });

    expect(initial).toMatchObject({
      freshness: {
        retrievedAt: '2024-01-01T00:00:00.000Z',
        staleAt: '2024-01-02T00:00:00.000Z',
        isStale: false,
      },
    });
    expect(stale).toMatchObject({
      status: 'available',
      freshness: {
        retrievedAt: '2024-01-01T00:00:00.000Z',
        staleAt: '2024-01-02T00:00:00.000Z',
        isStale: true,
      },
    });
    expect(empty).toMatchObject({
      status: 'available',
      holidays: [],
      freshness: { isStale: true },
    });

    jest.advanceTimersByTime(29 * day);

    expect(await service.lookup({ date: '2024-02-29', countryCode: 'HU' })).toMatchObject({
      status: 'unavailable',
      reason: 'PROVIDER_TIMEOUT',
    });
  });

  it('does not cache failures or confirmed unsupported results and recovers', async () => {
    lookup
      .mockRejectedValueOnce(new HolidaysProviderFailure('PROVIDER_INVALID_RESPONSE'))
      .mockResolvedValueOnce({ supported: false })
      .mockResolvedValueOnce({ supported: true, holidays: [] });
    const request = { date: '2024-01-01', countryCode: 'HU' };

    expect(await service.lookup(request)).toMatchObject({
      status: 'unavailable',
      reason: 'PROVIDER_INVALID_RESPONSE',
    });
    expect(await service.lookup(request)).toMatchObject({ status: 'unsupported' });
    expect(await service.lookup(request)).toMatchObject({ status: 'available', holidays: [] });
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it('classifies an unexpected provider implementation error as internal', async () => {
    lookup.mockRejectedValueOnce(new Error('private implementation detail'));

    expect(await service.lookup({ date: '2024-01-01', countryCode: 'HU' })).toEqual({
      date: '2024-01-01',
      countryCode: 'HU',
      status: 'unavailable',
      reason: 'INTERNAL_ERROR',
    });
  });

  it('retains a valid empty annual result during a refresh failure', async () => {
    lookup
      .mockResolvedValueOnce({ supported: true, holidays: [] })
      .mockRejectedValueOnce(new HolidaysProviderFailure('PROVIDER_UNAVAILABLE'));
    const request = { date: '2024-01-01', countryCode: 'HU' };
    await service.lookup(request);
    jest.advanceTimersByTime(day);

    expect(await service.lookup(request)).toMatchObject({
      status: 'available',
      holidays: [],
      freshness: { isStale: true },
    });
  });

  it('recovers after the provider request budget resets', async () => {
    const previous = process.env.HOLIDAYS_PROVIDER_BUDGET_MINUTE;
    process.env.HOLIDAYS_PROVIDER_BUDGET_MINUTE = '1';

    try {
      service = new HolidaysService({ lookup });
      lookup.mockResolvedValue({ supported: true, holidays: [] });

      await service.lookup({ date: '2024-01-01', countryCode: 'HU' });
      const request = { date: '2024-01-01', countryCode: 'US' };

      expect(await service.lookup(request)).toMatchObject({ status: 'unavailable' });
      expect(lookup).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(60_000);

      expect(await service.lookup(request)).toMatchObject({ status: 'available' });
      expect(lookup).toHaveBeenCalledTimes(2);
    } finally {
      if (previous === undefined) {
        delete process.env.HOLIDAYS_PROVIDER_BUDGET_MINUTE;
      } else {
        process.env.HOLIDAYS_PROVIDER_BUDGET_MINUTE = previous;
      }
    }
  });

  it('evicts the least recently used annual entry at the configured capacity', async () => {
    const previous = process.env.HOLIDAYS_CACHE_MAX_ENTRIES;
    process.env.HOLIDAYS_CACHE_MAX_ENTRIES = '1';

    try {
      service = new HolidaysService({ lookup });
      lookup.mockResolvedValue({ supported: true, holidays: [] });

      await service.lookup({ date: '2024-01-01', countryCode: 'HU' });
      await service.lookup({ date: '2024-01-01', countryCode: 'US' });
      await service.lookup({ date: '2024-01-01', countryCode: 'HU' });

      expect(lookup).toHaveBeenCalledTimes(3);
    } finally {
      if (previous === undefined) {
        delete process.env.HOLIDAYS_CACHE_MAX_ENTRIES;
      } else {
        process.env.HOLIDAYS_CACHE_MAX_ENTRIES = previous;
      }
    }
  });
});
