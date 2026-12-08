import { Controller, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MessagePattern, Payload, Transport } from '@nestjs/microservices';

import { pingPatterns, type PingRequest } from '@weather-news/contracts';

import {
  startControlledPeer,
  startGateway,
  startTcpService,
  requestGateway,
} from './test-support/gateway-transport';
import { withCleanup } from './test-support/transport-lifecycle';

const received = jest.fn<void, [PingRequest]>();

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
