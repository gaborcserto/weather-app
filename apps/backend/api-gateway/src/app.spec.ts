import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import type { Request } from 'express';
import { firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, expect, test, vi } from 'vitest';

import { AppController } from './app.module';

const request = { requestId: 'test-id' } as Request & { requestId: string };

afterEach(() => vi.restoreAllMocks());

test('forwards a correlated request to the weather service', async () => {
  const client = ClientProxyFactory.create({ transport: Transport.TCP });
  const send = vi.spyOn(client, 'send').mockReturnValue(of({ service: 'weather' }));
  const controller = new AppController(client, client, client, client);

  await expect(firstValueFrom(controller.weatherPing(request))).resolves.toEqual({
    service: 'weather',
  });
  expect(send).toHaveBeenCalledWith('weather.ping', { requestId: 'test-id' });
});

test('readiness fails if a service is unavailable', async () => {
  const healthy = ClientProxyFactory.create({ transport: Transport.TCP });
  const unavailable = ClientProxyFactory.create({ transport: Transport.TCP });
  vi.spyOn(healthy, 'send').mockImplementation((pattern: string) =>
    of({ service: pattern.split('.')[0] }),
  );
  vi.spyOn(unavailable, 'send').mockReturnValue(throwError(() => new Error('offline')));
  const readyController = new AppController(healthy, healthy, healthy, healthy);
  const controller = new AppController(healthy, healthy, unavailable, healthy);

  await expect(readyController.ready(request)).resolves.toEqual({ status: 'ready' });
  await expect(controller.ready(request)).rejects.toThrow();
  await expect(firstValueFrom(controller.weatherPing(request))).resolves.toEqual({
    service: 'weather',
  });
});
