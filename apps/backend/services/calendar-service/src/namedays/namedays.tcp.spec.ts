import type { Server } from 'node:net';

import { NestFactory } from '@nestjs/core';
import {
  ClientProxyFactory,
  Transport,
  type ClientProxy,
  type MicroserviceOptions,
} from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { calendarPatterns } from '@weather-news/contracts';

import { NamedaysModule } from './namedays.module';
import { NamedaysService } from './namedays.service';

describe('namedays TCP transport', () => {
  let app: Awaited<ReturnType<typeof NestFactory.createMicroservice>>;
  let client: ClientProxy;

  beforeAll(async () => {
    app = await NestFactory.createMicroservice<MicroserviceOptions>(NamedaysModule, {
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
      logger: false,
    });

    try {
      await app.listen();
      const address = app.unwrap<Server>().address();

      if (!address || typeof address === 'string') {
        throw new Error('Missing TCP address');
      }

      client = ClientProxyFactory.create({
        transport: Transport.TCP,
        options: { host: '127.0.0.1', port: address.port },
      });
    } catch (error) {
      try {
        await app.close();
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'TCP setup and cleanup failed', {
          cause: cleanupError,
        });
      }

      throw error;
    }
  });

  afterAll(async () => {
    const errors: unknown[] = [];

    try {
      client?.close();
    } catch (error) {
      errors.push(error);
    }

    try {
      await app?.close();
    } catch (error) {
      errors.push(error);
    }

    if (errors.length > 0) {
      throw new AggregateError(errors, 'TCP cleanup failed');
    }
  });

  const send = (payload: unknown) =>
    firstValueFrom(client.send(calendarPatterns.namedays, payload).pipe(timeout(3000)));

  it('preserves the request and applies leap-year mapping', async () => {
    const result = await send({ requestId: 'test', date: '2024-02-27', countryCode: 'HU' });

    expect(result).toMatchObject({
      date: '2024-02-27',
      countryCode: 'HU',
      supported: true,
      primary: ['Edina'],
    });
  });

  it('preserves multiple accented primary and secondary names', async () => {
    const result = await send({ date: '2023-02-27', countryCode: 'HU' });

    expect(result).toMatchObject({
      supported: true,
      primary: ['Ákos', 'Bátor'],
      secondary: expect.arrayContaining(['Akács', 'Gábriel']),
    });
  });

  it('distinguishes a supported empty date', async () => {
    await expect(send({ date: '2024-02-24', countryCode: 'HU' })).resolves.toEqual({
      date: '2024-02-24',
      countryCode: 'HU',
      supported: true,
      primary: [],
      secondary: [],
    });
  });

  it('returns an unsupported country response', async () => {
    await expect(send({ date: '2024-01-01', countryCode: 'DE' })).resolves.toEqual({
      date: '2024-01-01',
      countryCode: 'DE',
      supported: false,
    });
  });

  it.each([
    ['missing date', { countryCode: 'HU' }],
    ['missing country', { date: '2024-01-01' }],
    ['malformed date', { date: 'bad', countryCode: 'HU' }],
    ['invalid date for unsupported country', { date: '2023-02-29', countryCode: 'DE' }],
    ['invalid country', { date: '2024-01-01', countryCode: 'hu' }],
  ])('rejects %s with the transport error code', async (_name, payload) => {
    await expect(send(payload)).rejects.toEqual({ code: 'INVALID_NAMEDAYS_REQUEST' });
  });

  it('does not expose unexpected internal errors over TCP', async () => {
    const lookup = vi.spyOn(app.get(NamedaysService), 'getNamedays').mockImplementation(() => {
      throw new Error('private filesystem detail');
    });

    try {
      await expect(send({ date: '2024-01-01', countryCode: 'HU' })).rejects.toEqual({
        status: 'error',
        message: 'Internal server error',
      });
    } finally {
      lookup.mockRestore();
    }
  });
});
