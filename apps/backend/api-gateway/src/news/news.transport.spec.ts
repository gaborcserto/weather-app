import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, Payload, Transport } from '@nestjs/microservices';
import { expect, it, vi } from 'vitest';

import { pingPatterns, type PingRequest } from '@weather-news/contracts';

import {
  startControlledPeer,
  startGateway,
  startTcpService,
  requestGateway,
} from '../test-support/gateway-transport';
import { withCleanup } from '../test-support/transport-lifecycle';

const received = vi.fn<(request: PingRequest) => void>();

@Controller()
class NewsPeer {
  @MessagePattern(pingPatterns.news)
  ping(@Payload() request: PingRequest) {
    received(request);

    return { service: 'news' };
  }
}

@Module({ controllers: [NewsPeer] })
class NewsPeerModule {}

@Controller()
class OtherServicePeers {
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
}

@Module({ controllers: [OtherServicePeers] })
class OtherServicePeersModule {}

it('routes the correlated News ping over TCP', async () => {
  await withCleanup(async (register) => {
    const peer = await startTcpService(
      () =>
        NestFactory.createMicroservice(NewsPeerModule, {
          transport: Transport.TCP,
          options: { host: '127.0.0.1', port: 0 },
          logger: false,
        }),
      register,
    );
    const port = await startGateway(
      { NEWS_HOST: '127.0.0.1', NEWS_PORT: String(peer.port) },
      register,
    );
    const response = await requestGateway(port, '/api/v1/news/ping', {
      headers: { 'x-request-id': 'news-test', connection: 'close' },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ service: 'news' });
    expect(received).toHaveBeenCalledWith({ requestId: 'news-test' });
  });
}, 15000);

it('keeps liveness and other services usable during a News outage', async () => {
  await withCleanup(async (register) => {
    const peers = await startTcpService(
      () =>
        NestFactory.createMicroservice(OtherServicePeersModule, {
          transport: Transport.TCP,
          options: { host: '127.0.0.1', port: 0 },
          logger: false,
        }),
      register,
    );
    const closedPeer = await startControlledPeer('destroy', register);
    const port = await startGateway(
      {
        NEWS_PORT: String(closedPeer.port),
        WEATHER_PORT: String(peers.port),
        GEOCODING_PORT: String(peers.port),
        CALENDAR_PORT: String(peers.port),
        TCP_TIMEOUT_MS: '1000',
      },
      register,
    );

    const options = { headers: { connection: 'close', 'x-request-id': 'news-outage' } };
    const unavailable = await requestGateway(port, '/api/v1/news/sources', options);
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      requestId: 'news-outage',
    });
    const paths = [
      '/api/health',
      '/api/ready',
      '/api/v1/weather/ping',
      '/api/v1/geocoding/ping',
      '/api/v1/calendar/ping',
    ];
    const responses = await Promise.all(paths.map((path) => requestGateway(port, path, options)));
    expect(responses.map(({ status }) => status)).toEqual([200, 503, 200, 200, 200]);
    await Promise.all(responses.map((response) => response.json()));
  });
}, 15000);

it('maps a silent News articles peer to the safe News-specific timeout', async () => {
  await withCleanup(async (register) => {
    const peer = await startControlledPeer('silent', register);
    const gateway = await startGateway(
      {
        NEWS_PORT: String(peer.port),
        TCP_TIMEOUT_MS: '300',
        NEWS_TCP_TIMEOUT_MS: '10000',
      },
      register,
    );

    const response = await fetch(
      'http://127.0.0.1:' + gateway + '/api/v1/news/articles?sources=444',
      {
        headers: { connection: 'close', 'x-request-id': 'news-articles-timeout' },
        signal: AbortSignal.timeout(14000),
      },
    );

    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({
      code: 'SERVICE_TIMEOUT',
      requestId: 'news-articles-timeout',
    });
  });
}, 18000);

it('returns a safe timeout when News does not respond', async () => {
  await withCleanup(async (register) => {
    const peer = await startControlledPeer('silent', register);
    const port = await startGateway(
      { NEWS_HOST: '127.0.0.1', NEWS_PORT: String(peer.port), TCP_TIMEOUT_MS: '300' },
      register,
    );
    const response = await requestGateway(port, '/api/v1/news/ping', {
      headers: { 'x-request-id': 'news-timeout', connection: 'close' },
    });

    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({
      code: 'SERVICE_TIMEOUT',
      requestId: 'news-timeout',
    });
  });
}, 15000);
