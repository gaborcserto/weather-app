import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NEVER, of, throwError, type Observable } from 'rxjs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  calendarPatterns,
  type NamedaysResponse,
  type NamedaysTcpRequest,
} from '@weather-news/contracts';

import { NamedaysController } from './namedays.controller';

const send =
  vi.fn<(pattern: string, request: NamedaysTcpRequest) => Observable<NamedaysResponse>>();

@Module({
  controllers: [NamedaysController],
  providers: [{ provide: 'CALENDAR', useValue: { send } }],
})
class TestModule {}

describe('namedays HTTP route', () => {
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });

    try {
      await app.listen(0, '127.0.0.1');
      const address = app.getHttpServer().address();

      if (!address || typeof address === 'string') {
        throw new Error('Missing HTTP address');
      }

      url = `http://127.0.0.1:${address.port}/api/v1/calendar/namedays`;
    } catch (error) {
      try {
        await app.close();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'HTTP setup and cleanup failed', {
          cause: cleanupError,
        });
      }

      throw error;
    }
  });

  afterEach(() => send.mockReset());

  afterAll(async () => {
    if (app) {
      const errors: unknown[] = [];

      try {
        app.getHttpServer().closeAllConnections();
      } catch (error) {
        errors.push(error);
      }

      try {
        await app.close();
      } catch (error) {
        errors.push(error);
      }

      if (errors.length > 0) {
        throw new AggregateError(errors, 'HTTP cleanup failed');
      }
    }
  });

  it.each<NamedaysResponse>([
    {
      date: '2024-02-25',
      countryCode: 'HU',
      supported: true,
      primary: ['Mátyás'],
      secondary: ['Mátyáska'],
    },
    { date: '2024-02-24', countryCode: 'HU', supported: true, primary: [], secondary: [] },
    { date: '2024-01-01', countryCode: 'DE', supported: false },
  ])('returns the service response for $date and $countryCode', async (response) => {
    send.mockReturnValue(of(response));

    const result = await fetch(`${url}?date=${response.date}&countryCode=${response.countryCode}`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(response);
    expect(send).toHaveBeenCalledWith(calendarPatterns.namedays, {
      requestId: undefined,
      date: response.date,
      countryCode: response.countryCode,
    });
  });

  it.each([
    ['missing date', 'countryCode=HU'],
    ['missing country', 'date=2024-01-01'],
    ['date format', 'date=2024-1-01&countryCode=HU'],
    ['invalid date', 'date=2023-02-29&countryCode=DE'],
    ['invalid country', 'date=2024-01-01&countryCode=hu'],
    ['repeated date', 'date=2024-01-01&date=2024-01-02&countryCode=HU'],
    ['repeated country', 'date=2024-01-01&countryCode=HU&countryCode=DE'],
    ['unknown field', 'date=2024-01-01&countryCode=HU&extra=1'],
  ])('rejects %s before TCP', async (_name, query) => {
    const result = await fetch(`${url}?${query}`, { signal: AbortSignal.timeout(3000) });

    expect(result.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid downstream request', { code: 'INVALID_NAMEDAYS_REQUEST' }, 400],
    ['unavailable service', new Error('private detail'), 503],
  ])('maps %s safely', async (_name, error, status) => {
    send.mockReturnValue(throwError(() => error));

    const result = await fetch(`${url}?date=2024-01-01&countryCode=HU`, {
      signal: AbortSignal.timeout(3000),
    });

    expect(result.status).toBe(status);
    expect(await result.text()).not.toContain('private detail');
  });

  it('times out a nonresponsive TCP call', async () => {
    const previous = process.env.TCP_TIMEOUT_MS;
    process.env.TCP_TIMEOUT_MS = '50';
    send.mockReturnValue(NEVER);

    try {
      const result = await fetch(`${url}?date=2024-01-01&countryCode=HU`, {
        signal: AbortSignal.timeout(3000),
      });

      expect(result.status).toBe(504);
      expect(await result.text()).not.toContain('private detail');
    } finally {
      if (previous === undefined) {
        delete process.env.TCP_TIMEOUT_MS;
      } else {
        process.env.TCP_TIMEOUT_MS = previous;
      }
    }
  });
});
