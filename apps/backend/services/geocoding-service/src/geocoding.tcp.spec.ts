import { once } from 'node:events';
import { createConnection, createServer, type Server, type Socket } from 'node:net';

import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ClientProxyFactory, Transport, type MicroserviceOptions } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { expect, it, vi } from 'vitest';

import { ProviderTransportError } from '@weather-news/backend-common';
import type { GeocodingLocation, GeocodingSearchRequest } from '@weather-news/contracts';

import { GeocodingController, ReverseGeocodingController } from './geocoding/geocoding.controller';
import { GEOCODING_PROVIDER, REVERSE_GEOCODING_PROVIDER } from './geocoding/geocoding.provider';
import { GeocodingService } from './geocoding/geocoding.service';
import { ReverseGeocodingService } from './geocoding/reverse-geocoding.service';
import { NominatimReverseClient } from './integrations/nominatim/nominatim.client';
import { NominatimReverseProvider } from './integrations/nominatim/nominatim.reverse-provider';
import { OpenMeteoGeocodingClient } from './integrations/open-meteo/open-meteo.client';
import { OpenMeteoGeocodingProvider } from './integrations/open-meteo/open-meteo.geocoding-provider';

const search =
  vi.fn<
    (...args: Parameters<OpenMeteoGeocodingClient['search']>) => Promise<GeocodingLocation[]>
  >();
const reverse = vi.fn<NominatimReverseClient['reverse']>();

@Module({
  controllers: [GeocodingController, ReverseGeocodingController],
  providers: [
    GeocodingService,
    OpenMeteoGeocodingProvider,
    { provide: GEOCODING_PROVIDER, useExisting: OpenMeteoGeocodingProvider },
    { provide: OpenMeteoGeocodingClient, useValue: { search } },
    ReverseGeocodingService,
    NominatimReverseProvider,
    { provide: REVERSE_GEOCODING_PROVIDER, useExisting: NominatimReverseProvider },
    { provide: NominatimReverseClient, useValue: { reverse } },
  ],
})
class TestModule {}

const cleanupTimeoutMs = 3000;
const requestTimeoutMs = 3000;
type Cleanup = () => void | Promise<void>;

async function boundedCleanup(cleanup: Cleanup): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      Promise.resolve().then(cleanup),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Cleanup timed out')), cleanupTimeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function withCleanup(
  run: (register: (cleanup: Cleanup) => void) => Promise<void>,
): Promise<void> {
  const cleanups: Cleanup[] = [];
  const errors: unknown[] = [];

  try {
    await run((cleanup) => cleanups.push(cleanup));
  } catch (error) {
    errors.push(error);
  } finally {
    for (const cleanup of cleanups.reverse()) {
      try {
        await boundedCleanup(cleanup);
      } catch (error) {
        errors.push(error);
      }
    }
  }

  if (errors.length > 0) {
    throw new AggregateError(errors, 'Test or cleanup failed');
  }
}

function registerServerCleanup(server: Server, register: (cleanup: Cleanup) => void): void {
  const sockets = new Set<Socket>();
  let started = false;
  let closed = false;
  let cleaning = false;

  const onListening = () => {
    started = true;

    if (cleaning) {
      server.close();
    }
  };

  const onClose = () => {
    closed = true;
  };

  const onConnection = (socket: Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  };

  server.once('listening', onListening);
  server.once('close', onClose);
  server.on('connection', onConnection);

  register(async () => {
    cleaning = true;

    try {
      for (const socket of sockets) {
        socket.destroy();
      }

      if (started && !closed) {
        const closeEvent = once(server, 'close', { signal: AbortSignal.timeout(cleanupTimeoutMs) });

        if (server.listening) {
          server.close();
        }

        await closeEvent;
      }
    } finally {
      if (started || closed) {
        server.off('listening', onListening);
      }

      server.off('close', onClose);
      server.off('connection', onConnection);
    }
  });
}

it('closes a server that starts listening after cleanup', async () => {
  const server = createServer();
  try {
    await withCleanup(async (register) => {
      registerServerCleanup(server, register);
    });

    const closed = once(server, 'close', { signal: AbortSignal.timeout(cleanupTimeoutMs) });

    server.listen(0, '127.0.0.1');
    await closed;

    expect(server.listening).toBe(false);
  } finally {
    if (server.listening) {
      const closed = once(server, 'close', { signal: AbortSignal.timeout(cleanupTimeoutMs) });

      server.close();
      await closed;
    }
  }
});

it('serves search and reverse geocoding over TCP and recovers after a provider failure', async () => {
  await withCleanup(async (register) => {
    register(() => {
      search.mockReset();
      reverse.mockReset();
    });

    const app = await NestFactory.createMicroservice<MicroserviceOptions>(TestModule, {
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
      logger: false,
    });

    register(() => app.close());

    const server = app.unwrap<Server>();
    registerServerCleanup(server, register);

    await app.listen();

    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Missing TCP address');
    }

    const client = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: address.port },
    });

    register(() => client.close());

    const request: GeocodingSearchRequest = {
      requestId: 'test',
      query: 'Budapest',
      language: 'en',
      limit: 10,
    };

    search
      .mockRejectedValueOnce(new ProviderTransportError('INVALID_RESPONSE'))
      .mockResolvedValueOnce([]);

    await expect(
      firstValueFrom(client.send('geocoding.search', request).pipe(timeout(requestTimeoutMs))),
    ).rejects.toMatchObject({ code: 'PROVIDER_INVALID_RESPONSE' });

    await expect(
      firstValueFrom(client.send('geocoding.search', request).pipe(timeout(requestTimeoutMs))),
    ).resolves.toMatchObject({ locations: [], freshness: { isStale: false } });

    await expect(
      firstValueFrom(
        client
          .send('geocoding.search', { ...request, query: 'ab' })
          .pipe(timeout(requestTimeoutMs)),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_GEOCODING_REQUEST' });

    const position = { requestId: 'test', latitude: 47.5, longitude: 19.04, language: 'en' };
    const place: GeocodingLocation = {
      name: 'Budapest',
      latitude: 47.5,
      longitude: 19.04,
      country: 'Hungary',
      countryCode: 'HU',
      administrativeAreas: [],
      timezone: null,
    };

    reverse.mockResolvedValueOnce(place);

    await expect(
      firstValueFrom(client.send('geocoding.reverse', position).pipe(timeout(requestTimeoutMs))),
    ).resolves.toMatchObject({ location: place, freshness: { isStale: false } });

    await expect(
      firstValueFrom(
        client
          .send('geocoding.reverse', { ...position, longitude: 181 })
          .pipe(timeout(requestTimeoutMs)),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_GEOCODING_REQUEST' });
  });
}, 20000);

it('cleans up acquired resources when later setup fails', async () => {
  const events: string[] = [];
  const setupError = new Error('client creation failed');

  await expect(
    withCleanup(async (register) => {
      register(() => {
        events.push('app');
      });

      throw setupError;
    }),
  ).rejects.toMatchObject({ errors: [setupError] });

  expect(events).toEqual(['app']);
});

it('continues cleanup and retains errors after a cleanup fails', async () => {
  const events: string[] = [];
  const setupError = new Error('assertion failed');
  const cleanupError = new Error('client cleanup failed');

  await expect(
    withCleanup(async (register) => {
      register(async () => {
        events.push('app');
      });

      register(() => {
        events.push('client');

        throw cleanupError;
      });

      throw setupError;
    }),
  ).rejects.toMatchObject({ errors: [setupError, cleanupError] });

  expect(events).toEqual(['client', 'app']);
});

it('continues cleanup after an operation stalls', async () => {
  const cleanup = vi.fn();

  await expect(
    withCleanup(async (register) => {
      register(cleanup);
      register(() => new Promise<void>(() => {}));
    }),
  ).rejects.toMatchObject({ errors: [expect.objectContaining({ message: 'Cleanup timed out' })] });

  expect(cleanup).toHaveBeenCalledTimes(1);
}, 5000);

it('closes an already-closing server and connected socket after a setup failure', async () => {
  const server = createServer();
  const setupError = new Error('later setup failed');
  let client: Socket | undefined;

  try {
    await expect(
      withCleanup(async (register) => {
        registerServerCleanup(server, register);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening', { signal: AbortSignal.timeout(requestTimeoutMs) });

        const address = server.address();

        if (!address || typeof address === 'string') {
          throw new Error('Missing TCP address');
        }

        const accepted = once(server, 'connection', {
          signal: AbortSignal.timeout(requestTimeoutMs),
        });

        client = createConnection(address.port, '127.0.0.1');
        await accepted;

        server.close();

        throw setupError;
      }),
    ).rejects.toMatchObject({ errors: [setupError] });

    if (client && !client.destroyed) {
      await once(client, 'close', { signal: AbortSignal.timeout(cleanupTimeoutMs) });
    }

    expect(server.listening).toBe(false);
    expect(client?.destroyed).toBe(true);
  } finally {
    client?.destroy();

    if (server.listening) {
      const closed = once(server, 'close', { signal: AbortSignal.timeout(cleanupTimeoutMs) });
      server.close();
      await closed;
    }
  }
}, 10000);
