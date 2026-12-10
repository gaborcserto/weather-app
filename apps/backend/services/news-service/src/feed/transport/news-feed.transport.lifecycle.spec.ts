import type { ServerResponse } from 'node:http';
import { request } from 'node:https';
import { createServer } from 'node:net';

import { describe, expect, it, vi } from 'vitest';

import { holdLookups } from './fixtures/dns-fixture';
import { listenLocally } from './fixtures/local-server';
import { fixtureClient, useTransportFixture } from './fixtures/transport-fixture';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
vi.mock('node:https', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:https')>()),
  request: vi.fn(),
}));
vi.mock('./public-address', () => ({
  isPublicAddress: (address: string) => address === '127.0.0.1',
}));

function delayRedirect(response: ServerResponse, location: string): void {
  const timer = setTimeout(() => response.writeHead(302, { location }).end(), 1200);
  response.once('close', () => clearTimeout(timer));
}

const fixture = useTransportFixture();

describe('News transport cancellation', () => {
  it('does not resolve DNS for an already cancelled request', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(fixtureClient().get('test', controller.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    });

    expect(fixture.dns).not.toHaveBeenCalled();
  });

  it('does not connect after cancellation during DNS, even if DNS resolves later', async () => {
    const pending = holdLookups();
    fixture.dns.mockImplementationOnce(pending.lookup);
    const controller = new AbortController();

    const cancelled = expect(fixtureClient().get('test', controller.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    });

    try {
      await pending.waitForEntry(cancelled);
      controller.abort();
      await cancelled;
    } finally {
      controller.abort();
      await pending.release();
      await Promise.allSettled([cancelled]);
    }

    expect(fixture.server.requests).toHaveLength(0);
    expect(request).not.toHaveBeenCalled();
  });

  it('cancels stalled response and closes its socket', async () => {
    fixture.server.respond((response) => response.writeHead(200).write('x'));
    const closed = fixture.server.nextClosedConnection();
    const controller = new AbortController();

    const cancelled = expect(fixtureClient().get('test', controller.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    });

    try {
      const abortWhenReceived = fixture.server.waitForRequests(1).then(() => controller.abort());
      const [socket] = await Promise.all([closed, cancelled, abortWhenReceived]);

      expect(socket.destroyed).toBe(true);
    } finally {
      controller.abort();
      await Promise.allSettled([cancelled]);
    }
  });

  it('cancels while awaiting a redirect without starting another hop', async () => {
    fixture.server.respond((response) => delayRedirect(response, '/next'));
    const controller = new AbortController();

    const cancelled = expect(fixtureClient().get('test', controller.signal)).rejects.toMatchObject({
      code: 'CANCELLED',
    });

    try {
      const abortWhenReceived = fixture.server.waitForRequests(1).then(() => controller.abort());
      await Promise.all([cancelled, abortWhenReceived]);

      expect(fixture.server.requests).toHaveLength(1);
      expect(fixture.dns).toHaveBeenCalledTimes(1);
    } finally {
      controller.abort();
      await Promise.allSettled([cancelled]);
    }
  });
});

describe('News transport deadlines', () => {
  it('terminates a stalled response at the absolute deadline', async () => {
    fixture.server.respond((response) => response.writeHead(200).write('x'));

    await expect(fixtureClient().get('test')).rejects.toMatchObject({ code: 'TIMEOUT' });
  }, 7000);

  it('stops waiting for DNS at the deadline and does not connect after a late answer', async () => {
    const pending = holdLookups();
    fixture.dns.mockImplementationOnce(pending.lookup);

    try {
      await expect(fixtureClient().get('test')).rejects.toMatchObject({ code: 'TIMEOUT' });
    } finally {
      await pending.release();
    }

    expect(fixture.dns).toHaveBeenCalledTimes(1);
    expect(fixture.server.requests).toHaveLength(0);
    expect(request).not.toHaveBeenCalled();
  }, 7000);

  it('times out while waiting for headers', async () => {
    fixture.server.respond(() => {});

    await expect(fixtureClient().get('test')).rejects.toMatchObject({ code: 'TIMEOUT' });
  }, 7000);

  it('times out a stalled TLS handshake and closes the socket', async () => {
    const tcp = createServer((socket) => socket.resume());
    const listener = await listenLocally(tcp);

    try {
      fixture.routeTo(listener.port);
      const closed = listener.nextClosedConnection();

      const [, socket] = await Promise.all([
        expect(fixtureClient().get('test')).rejects.toMatchObject({ code: 'TIMEOUT' }),
        closed,
      ]);

      expect(socket.destroyed).toBe(true);
    } finally {
      await listener.close();
    }
  }, 7000);

  it('enforces one deadline across successive redirects', async () => {
    fixture.server.respond((response, number) => delayRedirect(response, '/step' + number));

    await expect(fixtureClient().get('test')).rejects.toMatchObject({ code: 'TIMEOUT' });

    expect(fixture.server.requests.length).toBeGreaterThan(1);
  }, 7000);

  it('times out a body that continuously sends small chunks', async () => {
    fixture.server.respond((response) => {
      response.writeHead(200);
      const interval = setInterval(() => response.write('x'), 100);
      response.once('close', () => clearInterval(interval));
    });

    await expect(fixtureClient().get('test')).rejects.toMatchObject({ code: 'TIMEOUT' });
  }, 7000);
});
