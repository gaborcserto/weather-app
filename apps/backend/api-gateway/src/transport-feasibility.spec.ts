import { once } from 'node:events';
import { createConnection, createServer, type Server, type Socket } from 'node:net';

import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, Payload, Transport } from '@nestjs/microservices';

import type { PingRequest } from '@weather-news/contracts';

import {
  startTcpService,
  startControlledPeer,
  startGateway,
  requestGateway,
} from './test-support/gateway-transport';
import {
  withCleanup,
  registerServerCleanup,
  observeStartup,
  portOf,
} from './test-support/transport-lifecycle';

const received = jest.fn<void, [PingRequest]>();

@Controller()
class PingController {
  @MessagePattern('geocoding.ping')
  ping(@Payload() request: PingRequest) {
    received(request);

    return { service: 'geocoding' };
  }
}

@Module({ controllers: [PingController] })
class PingModule {}

function request(port: number): Promise<Response> {
  return requestGateway(port, '/api/v1/geocoding/ping', {
    headers: { 'x-request-id': 'feasibility-123', connection: 'close' },
    signal: AbortSignal.timeout(5000),
  });
}

function gatewayEnvironment(port: number): Record<string, string> {
  return { GEOCODING_PORT: String(port), GEOCODING_HOST: '127.0.0.1', TCP_TIMEOUT_MS: '300' };
}

it('binds Nest TCP and the real gateway to assigned loopback ports and propagates correlation', async () => {
  await withCleanup(async (register) => {
    const { port: tcpPort } = await startTcpService(
      () =>
        NestFactory.createMicroservice(PingModule, {
          transport: Transport.TCP,
          options: { host: '127.0.0.1', port: 0 },
          logger: false,
        }),
      register,
    );

    const httpPort = await startGateway(gatewayEnvironment(tcpPort), register);
    const response = await request(httpPort);

    expect(tcpPort).toBeGreaterThan(0);
    expect(httpPort).toBeGreaterThan(0);
    expect(httpPort).not.toBe(tcpPort);
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe('feasibility-123');
    expect(await response.json()).toEqual({ service: 'geocoding' });
    expect(received).toHaveBeenCalledWith({ requestId: 'feasibility-123' });
  });
}, 15000);

it.each(['destroy', 'silent'] as const)(
  'maps an owned %s TCP peer',
  async (mode) => {
    await withCleanup(async (register) => {
      const peer = await startControlledPeer(mode, register);
      const httpPort = await startGateway(gatewayEnvironment(peer.port), register);
      const response = await request(httpPort);

      expect(response.status).toBe(mode === 'destroy' ? 503 : 504);
      expect(response.headers.get('x-request-id')).toBe('feasibility-123');
      expect(await response.json()).toMatchObject({
        code: mode === 'destroy' ? 'SERVICE_UNAVAILABLE' : 'SERVICE_TIMEOUT',
        requestId: 'feasibility-123',
      });
    });
  },
  15000,
);

it('maps a stopped TCP service to a safe unavailable response', async () => {
  await withCleanup(async (register) => {
    const service = await NestFactory.createMicroservice(PingModule, {
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
      logger: false,
    });

    registerServerCleanup(service.unwrap<Server>(), register);
    let closed = false;

    register(async () => {
      if (!closed) {
        await service.close();
      }
    });

    await service.listen();
    const tcpPort = portOf(service.unwrap<Server>());
    const httpPort = await startGateway(gatewayEnvironment(tcpPort), register);
    await service.close();
    closed = true;
    const response = await request(httpPort);

    expect(response.status).toBe(503);
    expect(response.headers.get('x-request-id')).toBe('feasibility-123');
    expect(await response.json()).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'feasibility-123',
    });
  });
}, 15000);

it('restores the production configuration module after the override', async () => {
  const { gatewayAddress } = await import('@weather-news/backend-common');

  expect(() => gatewayAddress({ PORT: '0' })).toThrow('Invalid PORT');
});

it('binds two TCP microservices concurrently to different assigned ports', async () => {
  await withCleanup(async (register) => {
    const first = await NestFactory.createMicroservice(PingModule, {
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
      logger: false,
    });

    registerServerCleanup(first.unwrap<Server>(), register);
    register(() => first.close());

    const second = await NestFactory.createMicroservice(PingModule, {
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
      logger: false,
    });

    registerServerCleanup(second.unwrap<Server>(), register);
    register(() => second.close());
    await Promise.all([first.listen(), second.listen()]);

    expect(portOf(first.unwrap<Server>())).not.toBe(portOf(second.unwrap<Server>()));
  });
});

it('retains the original failure and attempts every cleanup after another cleanup fails', async () => {
  const original = new Error('test failure');
  const cleanupFailure = new Error('cleanup failure');
  const remainingCleanup = jest.fn();
  let result: unknown;

  try {
    await withCleanup(async (register) => {
      register(remainingCleanup);

      register(() => {
        throw cleanupFailure;
      });

      throw original;
    });
  } catch (error) {
    result = error;
  }

  expect(result).toBeInstanceOf(AggregateError);
  expect(result).toMatchObject({ errors: [original, cleanupFailure] });
  expect(remainingCleanup).toHaveBeenCalledTimes(1);
});

it('restores absent and present environment settings after a failed test', async () => {
  const priorPort = process.env.GEOCODING_PORT;
  const priorHost = process.env.GEOCODING_HOST;
  try {
    process.env.GEOCODING_PORT = '12345';
    delete process.env.GEOCODING_HOST;

    await expect(
      withCleanup(async (register) => {
        await startGateway(gatewayEnvironment(12345), register);
        throw new Error('deliberate failure');
      }),
    ).rejects.toThrow('Transport test or cleanup failed');

    expect(process.env.GEOCODING_PORT).toBe('12345');
    expect(process.env.GEOCODING_HOST).toBeUndefined();
  } finally {
    if (priorPort === undefined) {
      delete process.env.GEOCODING_PORT;
    } else {
      process.env.GEOCODING_PORT = priorPort;
    }

    if (priorHost === undefined) {
      delete process.env.GEOCODING_HOST;
    } else {
      process.env.GEOCODING_HOST = priorHost;
    }
  }
}, 15000);

it('closes a listener after readiness is cancelled and startup succeeds late', async () => {
  const server = createServer();
  const cancel = new AbortController();
  const startup = observeStartup(server);

  await expect(
    withCleanup(async (register) => {
      registerServerCleanup(server, register);
      cancel.abort(new Error('readiness cancelled'));
      await startup.ready(cancel.signal);
    }),
  ).rejects.toMatchObject({
    errors: [expect.objectContaining({ message: 'readiness cancelled' })],
  });

  const closed = once(server, 'close', { signal: AbortSignal.timeout(2500) });
  server.listen(0, '127.0.0.1');

  expect(await startup.settled).toEqual({ error: null });

  await closed;

  expect(server.listening).toBe(false);
});

it('observes late startup failure through the readiness observer', async () => {
  const occupied = createServer();
  occupied.listen(0, '127.0.0.1');
  await once(occupied, 'listening', { signal: AbortSignal.timeout(2500) });

  try {
    const server = createServer();
    const startup = observeStartup(server);
    const cancel = new AbortController();

    await expect(
      withCleanup(async (register) => {
        registerServerCleanup(server, register);
        cancel.abort(new Error('readiness cancelled'));
        await startup.ready(cancel.signal);
      }),
    ).rejects.toMatchObject({
      errors: [expect.objectContaining({ message: 'readiness cancelled' })],
    });

    server.listen(portOf(occupied), '127.0.0.1');
    const result = await startup.settled;

    expect(result.error).toMatchObject({ code: 'EADDRINUSE' });
    expect(server.listening).toBe(false);
  } finally {
    const closed = once(occupied, 'close', { signal: AbortSignal.timeout(2500) });
    occupied.close();
    await closed;
  }
});

it('closes an acquired listener and accepted connection after later setup fails', async () => {
  const server = createServer();
  const setupFailure = new Error('later setup failed');
  let client: Socket | undefined;
  try {
    await expect(
      withCleanup(async (register) => {
        registerServerCleanup(server, register);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening', { signal: AbortSignal.timeout(2500) });
        const accepted = once(server, 'connection', { signal: AbortSignal.timeout(2500) });
        client = createConnection(portOf(server), '127.0.0.1');
        await accepted;
        server.close();
        throw setupFailure;
      }),
    ).rejects.toMatchObject({ errors: [setupFailure] });

    if (client && !client.destroyed) {
      await once(client, 'close', { signal: AbortSignal.timeout(2500) });
    }

    expect(server.listening).toBe(false);
    expect(client?.destroyed).toBe(true);
  } finally {
    client?.destroy();

    if (server.listening) {
      server.close();
    }
  }
});

it('forces listener disposal after a stalled application close and reports the timeout', async () => {
  const server = createServer();
  const original = new Error('assertion failed');
  const remaining = jest.fn();

  await expect(
    withCleanup(async (register) => {
      register(remaining);
      registerServerCleanup(server, register);
      server.listen(0, '127.0.0.1');
      await once(server, 'listening', { signal: AbortSignal.timeout(2500) });
      register(() => new Promise<void>(() => undefined));
      throw original;
    }),
  ).rejects.toMatchObject({
    errors: [original, expect.objectContaining({ message: 'Cleanup timed out' })],
  });

  expect(server.listening).toBe(false);
  expect(remaining).toHaveBeenCalledTimes(1);
}, 10000);

it('restores a spy after a later setup failure', async () => {
  const originalNow = Date.now;
  const setupFailure = new Error('setup failed');

  await expect(
    withCleanup(async (register) => {
      const spy = jest.spyOn(Date, 'now').mockReturnValue(123);
      register(() => spy.mockRestore());

      expect(Date.now()).toBe(123);

      throw setupFailure;
    }),
  ).rejects.toMatchObject({ errors: [setupFailure] });

  expect(Date.now).toBe(originalNow);
});

it('closes the acquired gateway when listening fails', async () => {
  const occupied = createServer();
  occupied.listen(0, '127.0.0.1');
  await once(occupied, 'listening', { signal: AbortSignal.timeout(2500) });
  const occupiedPort = portOf(occupied);
  let acquiredServer: Server | undefined;
  jest.resetModules();
  jest.doMock('@weather-news/backend-common', () => ({
    ...jest.requireActual<typeof import('@weather-news/backend-common')>(
      '@weather-news/backend-common',
    ),
    gatewayAddress: () => ({ host: '127.0.0.1', port: occupiedPort }),
  }));

  try {
    const { bootstrap } = await import('./main');

    await expect(
      bootstrap((app) => {
        acquiredServer = app.getHttpServer();
      }),
    ).rejects.toMatchObject({ code: 'EADDRINUSE' });

    expect(acquiredServer).toBeDefined();
    expect(acquiredServer?.listening).toBe(false);
  } finally {
    jest.dontMock('@weather-news/backend-common');
    jest.resetModules();
    const closed = once(occupied, 'close', { signal: AbortSignal.timeout(2500) });
    occupied.close();
    await closed;
  }
});

it('owns the gateway before a delayed real listen and closes a late listener', async () => {
  jest.resetModules();
  jest.doMock('@weather-news/backend-common', () => ({
    ...jest.requireActual<typeof import('@weather-news/backend-common')>(
      '@weather-news/backend-common',
    ),
    gatewayAddress: () => ({ host: '127.0.0.1', port: 0 }),
  }));

  let releaseListen: () => void = () => {
    throw new Error('Listen not reached');
  };

  let announceListen: () => void = () => undefined;

  const listenReached = new Promise<void>((resolve) => {
    announceListen = resolve;
  });

  let ownedServer: Server | undefined;
  let closeApp: (() => Promise<void>) | undefined;
  try {
    const { bootstrap } = await import('./main');
    let outcome: Promise<{ error: unknown }> | undefined;

    await withCleanup(async (register) => {
      const startup = bootstrap((app) => {
        const server: Server = app.getHttpServer();
        ownedServer = server;
        closeApp = () => app.close();
        registerServerCleanup(server, register);
        const originalListen = server.listen;

        Object.defineProperty(server, 'listen', {
          configurable: true,
          value: (...args: unknown[]) => {
            releaseListen = () => {
              const callback = args[args.length - 1];
              if (typeof callback !== 'function') {
                throw new Error('Missing listen callback');
              }

              const delayedArgs = [
                ...args.slice(0, -1),
                (...callbackArgs: unknown[]) => {
                  Reflect.apply(
                    callback,
                    server,
                    server.listening ? callbackArgs : [new Error('Listener closed')],
                  );
                },
              ];

              Reflect.apply(originalListen, server, delayedArgs);
            };
            announceListen();

            return server;
          },
        });
      });

      outcome = startup.then(
        () => ({ error: null }),
        (error: unknown) => ({ error }),
      );
      await listenReached;

      expect(ownedServer).toBeDefined();
      expect(ownedServer?.listening).toBe(false);
    });

    if (!ownedServer || !outcome) {
      throw new Error('Gateway acquisition did not complete');
    }

    const closed = once(ownedServer, 'close', { signal: AbortSignal.timeout(2500) });
    releaseListen();
    await closed;
    const result = await outcome;

    expect(result.error).toMatchObject({ message: 'Listener closed' });
    expect(ownedServer.listening).toBe(false);
  } finally {
    await closeApp?.();
    jest.dontMock('@weather-news/backend-common');
    jest.resetModules();
  }
}, 15000);

it('preserves both startup and cleanup errors in the real bootstrap', async () => {
  const startupError = new Error('startup failure');
  const cleanupError = new Error('cleanup failure');
  let ownedServer: Server | undefined;
  jest.resetModules();
  jest.doMock('@weather-news/backend-common', () => ({
    ...jest.requireActual<typeof import('@weather-news/backend-common')>(
      '@weather-news/backend-common',
    ),
    gatewayAddress: () => ({ host: '127.0.0.1', port: 0 }),
  }));

  try {
    const { bootstrap } = await import('./main');

    await expect(
      bootstrap((app) => {
        ownedServer = app.getHttpServer();

        Object.defineProperty(app, 'close', {
          configurable: true,
          value: async () => {
            Reflect.deleteProperty(app, 'close');
            await app.close();
            throw cleanupError;
          },
        });

        throw startupError;
      }),
    ).rejects.toMatchObject({ errors: [startupError, cleanupError], cause: cleanupError });

    expect(ownedServer).toBeDefined();
    expect(ownedServer?.listening).toBe(false);
  } finally {
    jest.dontMock('@weather-news/backend-common');
    jest.resetModules();
  }
});

it('rejects overlapping gateways and permits sequential owned instances', async () => {
  for (let iteration = 0; iteration < 2; iteration++) {
    await withCleanup(async (register) => {
      const port = await startGateway(gatewayEnvironment(12345), register);

      expect(port).toBeGreaterThan(0);

      await expect(
        withCleanup(async (nestedRegister) => {
          jest.resetModules();
          const reloaded = await import('./test-support/gateway-transport');
          await reloaded.startGateway(gatewayEnvironment(12345), nestedRegister);
        }),
      ).rejects.toMatchObject({
        errors: [
          expect.objectContaining({
            message: 'Gateway test harness cannot run concurrently in one test environment',
          }),
        ],
      });
    });
  }
});
