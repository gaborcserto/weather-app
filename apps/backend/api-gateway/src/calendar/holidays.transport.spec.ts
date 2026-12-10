import { Logger, type DynamicModule, type INestMicroservice, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PublicHolidaysUnavailableReason } from '@weather-news/contracts';

import {
  startTcpService,
  startControlledPeer,
  startGateway,
} from '../test-support/gateway-transport';
import { withCleanup, type Cleanup } from '../test-support/transport-lifecycle';

type AnnualResult =
  | {
      supported: true;
      holidays: { date: string; localName: string | null; englishName: string | null }[];
    }
  | { supported: false };
const lookup = vi.fn<(countryCode: string, year: string) => Promise<AnnualResult>>();
const holiday = { date: '2024-01-01', localName: null, englishName: 'New Year' };

class TestCalendarModule {}

type NamedaysLookup = {
  getNamedays(
    date: string,
    countryCode: string,
  ): { primary: readonly string[]; secondary: readonly string[] } | null;
};

let NamedaysService: Type<NamedaysLookup>;
let DailyCalendarService: Type<{ lookup(input: unknown): Promise<unknown> }>;
let HolidaysProviderFailure: new (reason: PublicHolidaysUnavailableReason) => Error;

async function calendarModule(): Promise<DynamicModule> {
  // Load sequentially: concurrent loads can evaluate a shared module twice and break DI identity.
  const holidaysController = await vi.importActual<{ HolidaysController: Type<unknown> }>(
    '../../../services/calendar-service/src/holidays/holidays.controller',
  );
  const holidaysService = await vi.importActual<{ HolidaysService: Type<unknown> }>(
    '../../../services/calendar-service/src/holidays/holidays.service',
  );
  const namedaysModule = await vi.importActual<{ NamedaysModule: Type<unknown> }>(
    '../../../services/calendar-service/src/namedays/namedays.module',
  );
  const namedaysService = await vi.importActual<{ NamedaysService: Type<NamedaysLookup> }>(
    '../../../services/calendar-service/src/namedays/namedays.service',
  );
  const dailyController = await vi.importActual<{ DailyCalendarController: Type<unknown> }>(
    '../../../services/calendar-service/src/daily-calendar/daily-calendar.controller',
  );
  const dailyService = await vi.importActual<{
    DailyCalendarService: Type<{ lookup(input: unknown): Promise<unknown> }>;
  }>('../../../services/calendar-service/src/daily-calendar/daily-calendar.service');
  const provider = await vi.importActual<{
    HOLIDAYS_PROVIDER: symbol;
    HolidaysProviderFailure: new (reason: PublicHolidaysUnavailableReason) => Error;
  }>('../../../services/calendar-service/src/holidays/holidays.provider');
  NamedaysService = namedaysService.NamedaysService;
  DailyCalendarService = dailyService.DailyCalendarService;
  HolidaysProviderFailure = provider.HolidaysProviderFailure;

  return {
    module: TestCalendarModule,
    imports: [namedaysModule.NamedaysModule],
    controllers: [holidaysController.HolidaysController, dailyController.DailyCalendarController],
    providers: [
      DailyCalendarService,
      holidaysService.HolidaysService,
      { provide: provider.HOLIDAYS_PROVIDER, useValue: { lookup } },
    ],
  };
}

describe('Holidays HTTP to Calendar TCP', () => {
  let service: INestMicroservice | undefined;
  let port: number;
  let tcpPort: number;
  const cleanups: Cleanup[] = [];
  const register = (cleanup: Cleanup) => cleanups.push(cleanup);
  const cleanup = () =>
    withCleanup(async (add) => {
      for (const action of cleanups.splice(0)) {
        add(action);
      }
    });
  const realNow = Date.now;

  beforeAll(async () => {
    try {
      const env = {
        TCP_TIMEOUT_MS: '500',
        HOLIDAYS_CACHE_TTL_MS: '1000',
        HOLIDAYS_CACHE_RETENTION_MS: '60000',
      };
      const previous = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
      register(() => {
        for (const [key, value] of previous) {
          if (value === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = value;
          }
        }
      });
      Object.assign(process.env, env);
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow());
      register(() => clock.mockRestore());
      const calendar = await calendarModule();
      const peer = await startControlledPeer('destroy', register);
      const started = await startTcpService(
        () =>
          NestFactory.createMicroservice(calendar, {
            transport: Transport.TCP,
            options: { host: '127.0.0.1', port: 0 },
            logger: false,
          }),
        register,
      );
      service = started.service;
      tcpPort = started.port;
      port = await startGateway(
        {
          ...env,
          CALENDAR_HOST: '127.0.0.1',
          CALENDAR_PORT: String(tcpPort),
          WEATHER_HOST: '127.0.0.1',
          WEATHER_PORT: String(peer.port),
          GEOCODING_HOST: '127.0.0.1',
          GEOCODING_PORT: String(peer.port),
          NEWS_HOST: '127.0.0.1',
          NEWS_PORT: String(peer.port),
        },
        register,
      );
    } catch (error) {
      try {
        await cleanup();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Setup and cleanup failed', {
          cause: cleanupError,
        });
      }
      throw error;
    }
  }, 15000);

  afterAll(cleanup);
  beforeEach(() => {
    lookup.mockReset();
    vi.mocked(Date.now).mockImplementation(() => realNow());
  });

  function get(path: string) {
    return fetch(`http://127.0.0.1:${port}${path}`, {
      headers: { 'x-request-id': 'cal-123', connection: 'close' },
      signal: AbortSignal.timeout(4000),
    });
  }

  const path = (date: string, country: string) =>
    `/api/v1/calendar/holidays?date=${date}&countryCode=${country}`;

  it('propagates correlation and returns multiple holidays or an empty day from a fresh year', async () => {
    const log = vi.spyOn(Logger, 'log');
    lookup.mockResolvedValueOnce({
      supported: true,
      holidays: [holiday, { ...holiday, englishName: 'Another' }],
    });

    try {
      const response = await get(path('2024-01-01', 'HU'));

      expect(response.status).toBe(200);
      expect(response.headers.get('x-request-id')).toBe('cal-123');
      expect(await response.json()).toMatchObject({
        status: 'available',
        holidays: [
          { localName: null, englishName: 'New Year' },
          { localName: null, englishName: 'Another' },
        ],
        freshness: { isStale: false },
      });
      expect(log).toHaveBeenCalledWith(
        { requestId: 'cal-123', event: 'holidays-request' },
        'calendar-service',
      );
      expect(await (await get(path('2024-01-02', 'HU'))).json()).toMatchObject({
        status: 'available',
        holidays: [],
      });
      expect(lookup).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
    }
  });

  it('distinguishes unsupported country from empty', async () => {
    lookup.mockResolvedValueOnce({ supported: false });

    expect(await (await get(path('2025-01-01', 'ZZ'))).json()).toMatchObject({
      status: 'unsupported',
    });
  });

  it('rejects invalid requests arriving directly over TCP with a safe code', async () => {
    const client = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: tcpPort },
    });

    try {
      await expect(
        firstValueFrom(
          client
            .send('calendar.holidays.get', { date: 'invalid', countryCode: 'HU' })
            .pipe(timeout(3000)),
        ),
      ).rejects.toEqual({ code: 'INVALID_HOLIDAYS_REQUEST' });
      await expect(
        firstValueFrom(
          client
            .send('calendar.day.get', { date: 'invalid', countryCode: 'HU' })
            .pipe(timeout(3000)),
        ),
      ).rejects.toEqual({ code: 'INVALID_DAILY_CALENDAR_REQUEST' });
    } finally {
      client.close();
    }
  });

  it.each([
    'date=2023-02-29&countryCode=HU',
    'date=2024-01-01&countryCode=hu',
    'date=2024-01-01&countryCode=HU&extra=1',
  ])('rejects invalid input safely: %s', async (query) => {
    const result = await get(`/api/v1/calendar/holidays?${query}`);

    expect(result.status).toBe(400);
    expect(await result.json()).toMatchObject({ code: 'INVALID_REQUEST', requestId: 'cal-123' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each(['PROVIDER_TIMEOUT', 'PROVIDER_UNAVAILABLE', 'PROVIDER_INVALID_RESPONSE'] as const)(
    'returns %s without provider details',
    async (reason) => {
      const error = new HolidaysProviderFailure(reason);
      error.message = 'secret detail';
      lookup.mockRejectedValueOnce(error);

      const response = await get(path('2026-01-01', 'US'));

      expect(response.status).toBe(200);

      const body = await response.text();

      expect(JSON.parse(body)).toMatchObject({ status: 'unavailable', reason });
      expect(body).not.toContain('secret');
    },
  );

  it('does not expose unexpected provider implementation errors', async () => {
    lookup.mockRejectedValueOnce(new Error('private implementation detail'));

    const response = await get(path('2026-01-01', 'US'));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(JSON.parse(body)).toMatchObject({ status: 'unavailable', reason: 'INTERNAL_ERROR' });
    expect(body).not.toContain('private');
  });

  it('preserves original timestamps for stale matching and empty days', async () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    vi.mocked(Date.now).mockReturnValue(now);
    lookup.mockResolvedValueOnce({
      supported: true,
      holidays: [{ ...holiday, date: '2027-01-01' }],
    });

    const first = await (await get(path('2027-01-01', 'AT'))).json();
    vi.mocked(Date.now).mockReturnValue(now + 1000);
    lookup.mockRejectedValue(new HolidaysProviderFailure('PROVIDER_UNAVAILABLE'));

    expect(await (await get(path('2027-01-01', 'AT'))).json()).toEqual({
      ...first,
      freshness: { ...first.freshness, isStale: true },
    });
    expect(await (await get(path('2027-01-02', 'AT'))).json()).toMatchObject({
      status: 'available',
      holidays: [],
      freshness: { ...first.freshness, isStale: true },
    });
  });

  it('keeps Namedays and liveness available when Holidays fails', async () => {
    lookup.mockRejectedValueOnce(new HolidaysProviderFailure('PROVIDER_UNAVAILABLE'));

    expect(await (await get(path('2028-01-01', 'HU'))).json()).toMatchObject({
      status: 'unavailable',
    });
    expect(
      await (await get('/api/v1/calendar/namedays?date=2028-01-01&countryCode=HU')).json(),
    ).toMatchObject({ supported: true });
    expect(await (await get('/api/health')).json()).toEqual({ status: 'ok' });
    expect((await get('/api/ready')).status).toBe(503);
  });

  it('returns a safe gateway timeout when TCP does not answer', async () => {
    let release: (result: AnnualResult) => void = () => undefined;

    lookup.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    try {
      const result = await get(path('2029-01-01', 'HU'));

      expect(result.status).toBe(504);
      expect(await result.json()).toMatchObject({ code: 'SERVICE_TIMEOUT', requestId: 'cal-123' });
    } finally {
      release({ supported: true, holidays: [] });
      await lookup.mock.results[0]?.value;
    }
  });

  it('returns both components and the correlation ID through the daily route', async () => {
    const log = vi.spyOn(Logger, 'log');
    lookup.mockResolvedValueOnce({
      supported: true,
      holidays: [{ ...holiday, date: '2031-01-01' }],
    });

    try {
      const response = await get('/api/v1/calendar/day?date=2031-01-01&countryCode=HU');

      expect(response.status).toBe(200);
      expect(response.headers.get('x-request-id')).toBe('cal-123');
      expect(await response.json()).toMatchObject({
        date: '2031-01-01',
        countryCode: 'HU',
        namedays: { status: 'available', primary: expect.any(Array), secondary: expect.any(Array) },
        holidays: {
          status: 'available',
          holidays: [{ localName: null, englishName: 'New Year' }],
          freshness: { isStale: false },
        },
      });
      expect(log).toHaveBeenCalledWith(
        { requestId: 'cal-123', event: 'daily-calendar-request' },
        'calendar-service',
      );
    } finally {
      log.mockRestore();
    }
  });

  it('returns empty and unsupported holidays without turning them into errors', async () => {
    lookup.mockResolvedValueOnce({ supported: true, holidays: [] });

    const empty = await get('/api/v1/calendar/day?date=2040-02-24&countryCode=HU');

    expect(await empty.json()).toMatchObject({
      namedays: { status: 'available', primary: [], secondary: [] },
      holidays: { status: 'available', holidays: [] },
    });

    lookup.mockResolvedValueOnce({ supported: false });

    const unsupported = await get('/api/v1/calendar/day?date=2032-01-01&countryCode=ZZ');

    // Hungarian name days do not depend on the location's country; only holidays do.
    expect(await unsupported.json()).toMatchObject({
      countryCode: 'ZZ',
      namedays: { status: 'available' },
      holidays: { status: 'unsupported' },
    });
  });

  it('serves Hungarian name days for a foreign location and its own country holidays', async () => {
    lookup.mockResolvedValueOnce({ supported: true, holidays: [] });
    lookup.mockResolvedValueOnce({ supported: true, holidays: [] });

    const hungary = await (await get('/api/v1/calendar/day?date=2041-12-10&countryCode=HU')).json();
    const usa = await (await get('/api/v1/calendar/day?date=2041-12-10&countryCode=US')).json();

    expect(usa).toMatchObject({ countryCode: 'US', namedays: hungary.namedays });
    expect(usa.namedays.primary.length).toBeGreaterThan(0);
    expect(lookup).toHaveBeenLastCalledWith('US', '2041');
  });

  it('retains the available section and safely serializes component failures in either direction', async () => {
    const namedays = service?.get(NamedaysService);
    if (!namedays) {
      throw new Error('Missing Namedays service');
    }

    lookup.mockRejectedValueOnce(new HolidaysProviderFailure('PROVIDER_TIMEOUT'));

    const holidaysFailure = await get('/api/v1/calendar/day?date=2033-01-01&countryCode=HU');

    expect(await holidaysFailure.json()).toMatchObject({
      namedays: { status: 'available' },
      holidays: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    });

    const failure = vi.spyOn(namedays, 'getNamedays').mockImplementation(() => {
      throw new Error('private nameday detail');
    });

    try {
      lookup.mockResolvedValueOnce({ supported: true, holidays: [] });

      const response = await get('/api/v1/calendar/day?date=2034-01-01&countryCode=HU');
      const body = await response.text();

      expect(response.status).toBe(200);
      expect(JSON.parse(body)).toMatchObject({
        namedays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
        holidays: { status: 'available', holidays: [] },
      });
      expect(body).not.toContain('private');

      lookup.mockRejectedValueOnce(new HolidaysProviderFailure('PROVIDER_INVALID_RESPONSE'));

      const both = await get('/api/v1/calendar/day?date=2035-01-01&countryCode=HU');

      expect(await both.json()).toMatchObject({
        namedays: { status: 'unavailable', reason: 'INTERNAL_ERROR' },
        holidays: { status: 'unavailable', reason: 'PROVIDER_INVALID_RESPONSE' },
      });
    } finally {
      failure.mockRestore();
    }
  });

  it('preserves original stale holiday freshness in the daily response', async () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    vi.mocked(Date.now).mockReturnValue(now);
    lookup.mockResolvedValueOnce({ supported: true, holidays: [] });

    const first = await (await get('/api/v1/calendar/day?date=2036-01-01&countryCode=HU')).json();

    vi.mocked(Date.now).mockReturnValue(now + 1000);
    lookup.mockRejectedValueOnce(new HolidaysProviderFailure('PROVIDER_UNAVAILABLE'));

    const stale = await (await get('/api/v1/calendar/day?date=2036-01-02&countryCode=HU')).json();

    expect(stale.holidays).toEqual({
      status: 'available',
      holidays: [],
      freshness: { ...first.holidays.freshness, isStale: true },
    });
  });

  it.each(['date=2023-02-29&countryCode=HU', 'date=2024-01-01&countryCode=hu'])(
    'rejects invalid daily query %s before invoking the provider',
    async (query) => {
      const response = await get(`/api/v1/calendar/day?${query}`);

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        code: 'INVALID_REQUEST',
        requestId: 'cal-123',
      });
      expect(lookup).not.toHaveBeenCalled();
    },
  );

  it('maps unexpected aggregation failures to a safe internal error', async () => {
    const calendar = service?.get(DailyCalendarService);
    if (!calendar) {
      throw new Error('Missing Daily Calendar service');
    }

    const failure = vi
      .spyOn(calendar, 'lookup')
      .mockRejectedValue(new Error('private aggregate detail'));

    try {
      const response = await get('/api/v1/calendar/day?date=2037-01-01&countryCode=HU');
      const body = await response.text();

      expect(response.status).toBe(500);
      expect(JSON.parse(body)).toMatchObject({ code: 'INTERNAL_ERROR', requestId: 'cal-123' });
      expect(body).not.toContain('private');
    } finally {
      failure.mockRestore();
    }
  });

  it('times out a nonresponsive daily request and keeps standalone routes available', async () => {
    let release: (result: AnnualResult) => void = () => undefined;

    lookup.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    try {
      const response = await get('/api/v1/calendar/day?date=2038-01-01&countryCode=HU');

      expect(response.status).toBe(504);
      expect(await response.json()).toMatchObject({
        code: 'SERVICE_TIMEOUT',
        requestId: 'cal-123',
      });
    } finally {
      release({ supported: true, holidays: [] });
      await lookup.mock.results[0]?.value;
    }

    expect((await get('/api/v1/calendar/namedays?date=2024-01-01&countryCode=HU')).status).toBe(
      200,
    );

    lookup.mockResolvedValueOnce({ supported: true, holidays: [] });

    const holidays = await get('/api/v1/calendar/holidays?date=2039-01-01&countryCode=HU');

    expect(await holidays.json()).toMatchObject({ status: 'available', holidays: [] });
  });

  it('returns a safe service unavailable response if Calendar stops', async () => {
    await service?.close();
    service = undefined;
    const result = await get(path('2030-01-01', 'HU'));

    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'cal-123',
    });

    const daily = await get('/api/v1/calendar/day?date=2030-01-01&countryCode=HU');

    expect(daily.status).toBe(503);
    expect(await daily.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE', requestId: 'cal-123' });
  });
});
