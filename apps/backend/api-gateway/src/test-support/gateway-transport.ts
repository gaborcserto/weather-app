import { createServer, type Server } from 'node:net';

import type { INestMicroservice } from '@nestjs/common';
import { vi } from 'vitest';

import { observeStartup, portOf, registerServerCleanup, type Cleanup } from './transport-lifecycle';

type Register = (cleanup: Cleanup) => void;
const gatewayLock = Symbol.for('weather-app.gateway-transport-test-lock');
const testEnvironment: typeof globalThis & { [gatewayLock]?: boolean } = globalThis;

export async function startTcpService(
  create: () => Promise<INestMicroservice>,
  register: Register,
): Promise<{ service: INestMicroservice; port: number }> {
  const service = await create();
  register(() => service.close());
  const server = service.unwrap<Server>();
  registerServerCleanup(server, register);
  await service.listen();

  return { service, port: portOf(server) };
}

export async function startControlledPeer(mode: 'destroy' | 'silent', register: Register) {
  const server = createServer((socket) => {
    if (mode === 'destroy') {
      socket.destroy();
    }
  });

  registerServerCleanup(server, register);
  const startup = observeStartup(server);
  server.listen(0, '127.0.0.1');
  await startup.ready(AbortSignal.timeout(3000));

  return { server, port: portOf(server) };
}

export async function startGateway(
  env: Record<string, string>,
  register: Register,
): Promise<number> {
  if (testEnvironment[gatewayLock]) {
    throw new Error('Gateway test harness cannot run concurrently in one test environment');
  }

  testEnvironment[gatewayLock] = true;

  register(() => {
    delete testEnvironment[gatewayLock];
  });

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
  vi.resetModules();
  vi.doMock('@weather-news/backend-common', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@weather-news/backend-common')>()),
    gatewayAddress: () => ({ host: '127.0.0.1', port: 0 }),
  }));

  register(() => {
    vi.doUnmock('@weather-news/backend-common');
    vi.resetModules();
  });

  const { bootstrap } = await import('../main');

  const gateway = await bootstrap((app) => {
    const server: Server = app.getHttpServer();
    registerServerCleanup(server, register);
    register(() => app.close());
  });

  const server: Server = gateway.getHttpServer();

  return portOf(server);
}

export function requestGateway(
  port: number,
  path: string,
  options: RequestInit,
): Promise<Response> {
  const deadline = AbortSignal.timeout(5000);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;

  return fetch(`http://127.0.0.1:${port}${path}`, { ...options, signal });
}
