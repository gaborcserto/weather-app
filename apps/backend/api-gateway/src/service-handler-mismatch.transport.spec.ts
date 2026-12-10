import { Controller, Logger, Module, type INestMicroservice } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, Transport } from '@nestjs/microservices';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { pingPatterns } from '@weather-news/contracts';

import { requestGateway, startGateway, startTcpService } from './test-support/gateway-transport';
import { withCleanup, type Cleanup } from './test-support/transport-lifecycle';

// Mirrors an outdated service build that still answers pings but registers no feature handlers.
@Controller()
class PingOnlyController {
  @MessagePattern(pingPatterns.weather)
  weather() {
    return { service: 'weather' };
  }

  @MessagePattern(pingPatterns.geocoding)
  geocoding() {
    return { service: 'geocoding' };
  }

  @MessagePattern(pingPatterns.calendar)
  calendar() {
    return { service: 'calendar' };
  }

  @MessagePattern(pingPatterns.news)
  news() {
    return { service: 'news' };
  }
}

@Module({ controllers: [PingOnlyController] })
class PingOnlyModule {}

const weatherQuery = new URLSearchParams({
  latitude: '47.5',
  longitude: '19',
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
});

describe('Gateway with services that lack feature message handlers', () => {
  let gatewayPort: number;
  const cleanups: Cleanup[] = [];
  const register = (cleanup: Cleanup) => cleanups.push(cleanup);
  const cleanup = () =>
    withCleanup(async (add) => {
      for (const action of cleanups.splice(0)) {
        add(action);
      }
    });

  beforeAll(async () => {
    try {
      const started = await startTcpService(
        (): Promise<INestMicroservice> =>
          NestFactory.createMicroservice(PingOnlyModule, {
            transport: Transport.TCP,
            options: { host: '127.0.0.1', port: 0 },
            logger: false,
          }),
        register,
      );
      const port = String(started.port);

      gatewayPort = await startGateway(
        {
          TCP_TIMEOUT_MS: '1000',
          WEATHER_HOST: '127.0.0.1',
          WEATHER_PORT: port,
          GEOCODING_HOST: '127.0.0.1',
          GEOCODING_PORT: port,
          CALENDAR_HOST: '127.0.0.1',
          CALENDAR_PORT: port,
          NEWS_HOST: '127.0.0.1',
          NEWS_PORT: port,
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
    vi.restoreAllMocks();
  });

  function get(path: string, requestId: string): Promise<Response> {
    return requestGateway(gatewayPort, path, {
      headers: { 'x-request-id': requestId, connection: 'close' },
    });
  }

  it('reports readiness from pings alone', async () => {
    const ready = await get('/api/ready', 'mismatch-ready');

    expect(ready.status).toBe(200);
  });

  it('logs a missing Weather handler as its cause behind the generic 503', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const result = await get(`/api/v1/weather?${weatherQuery}`, 'mismatch-weather');

    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'mismatch-weather',
    });
    expect(warn).toHaveBeenCalledWith({
      event: 'weather-service-failure',
      requestId: 'mismatch-weather',
      code: 'SERVICE_UNAVAILABLE',
      cause: 'no-handler',
    });
  });

  it('logs a missing Calendar handler with the request ID', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const result = await get('/api/v1/calendar/day?date=2026-12-09&countryCode=HU', 'mismatch-day');

    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE', retryable: true });
    expect(warn).toHaveBeenCalledWith({
      event: 'service-transport-failure',
      requestId: 'mismatch-day',
      statusCode: 503,
      cause: 'no-handler',
    });
  });
});
