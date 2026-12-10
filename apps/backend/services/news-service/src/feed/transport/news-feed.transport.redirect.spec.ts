import { describe, expect, it, vi } from 'vitest';

import { loopback } from './fixtures/dns-fixture';
import { fixtureClient, useTransportFixture } from './fixtures/transport-fixture';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
vi.mock('node:https', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:https')>()),
  request: vi.fn(),
}));
vi.mock('./public-address', () => ({
  isPublicAddress: (address: string) => address === '127.0.0.1',
}));

describe('News transport redirects', () => {
  const fixture = useTransportFixture();

  it('rejects a redirect loop after checking DNS at each distinct URL', async () => {
    fixture.server.respond((response) => response.writeHead(302, { location: '/next' }).end());

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'INVALID_DESTINATION',
    });

    expect(fixture.server.requests).toHaveLength(2);
    expect(fixture.dns).toHaveBeenCalledTimes(2);
  });

  it('rejects rebinding on the next hop', async () => {
    fixture.dns.mockResolvedValue([{ address: '10.0.0.1', family: 4 }]);
    fixture.dns.mockResolvedValueOnce([loopback]);
    fixture.server.respond((response) => response.writeHead(302, { location: '/next' }).end());

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'INVALID_DESTINATION',
    });

    expect(fixture.server.requests).toHaveLength(1);
    expect(fixture.dns).toHaveBeenCalledTimes(2);
  });

  it.each([
    'http://feed.test/x',
    'https://other.test/x',
    'https://feed.test:444/x',
    'https://user:pass@feed.test/x',
    'https://[bad',
  ])('rejects unsafe redirect %s', async (location) => {
    fixture.server.respond((response) => response.writeHead(302, { location }).end());

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'INVALID_DESTINATION',
    });

    expect(fixture.server.requests).toHaveLength(1);
  });

  it('rechecks TLS for an explicitly allowed cross-origin host', async () => {
    fixture.server.respond((response) =>
      response.writeHead(302, { location: 'https://other.test/' }).end(),
    );
    const client = fixtureClient({ redirectHosts: ['other.test'] });

    await expect(client.get('test')).rejects.toMatchObject({ code: 'UNAVAILABLE' });

    expect(fixture.dns).toHaveBeenCalledTimes(2);
  });

  it('follows an authorized same-origin relative redirect to success', async () => {
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response.writeHead(302, { location: '/next' }).end();
      } else {
        response.end('ok');
      }
    });

    const result = await fixtureClient().get('test');

    expect(Buffer.from(result).toString()).toBe('ok');
    expect(fixture.server.requests).toHaveLength(2);
    expect(fixture.dns).toHaveBeenCalledTimes(2);
  });

  it('follows an explicitly allowed cross-origin redirect with verified TLS', async () => {
    fixture.server.respond((response, number) => {
      if (number === 1) {
        fixture.server.presentCertificate('other');
        response.writeHead(302, { location: 'https://other.test/next' }).end();
      } else {
        response.end('ok');
      }
    });
    const client = fixtureClient({ redirectHosts: ['other.test'] });

    const result = await client.get('test');

    expect(Buffer.from(result).toString()).toBe('ok');
    expect(fixture.server.serverNames.at(-1)).toBe('other.test');
    expect(fixture.server.requests).toHaveLength(2);

    for (const headers of fixture.server.requests) {
      expect(headers.authorization).toBeUndefined();
      expect(headers.cookie).toBeUndefined();
    }
  });

  it('rejects a redirect chain exceeding the hop limit', async () => {
    fixture.server.respond((response, number) =>
      response.writeHead(302, { location: '/step' + number }).end(),
    );

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'INVALID_DESTINATION',
    });

    expect(fixture.server.requests).toHaveLength(4);
  });

  it('rejects a redirect without a Location header', async () => {
    fixture.server.respond((response) => response.writeHead(302).end());

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });

    expect(fixture.server.requests).toHaveLength(1);
  });

  it('closes the intermediate response socket before completing a redirect', async () => {
    const closed = fixture.server.nextClosedConnection();
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response.writeHead(302, { location: '/next' }).end();
      } else {
        // The last response cannot finish until the intermediate socket closes.
        void closed.then(
          () => response.end('ok'),
          () => response.destroy(),
        );
      }
    });

    const [result, socket] = await Promise.all([fixtureClient().get('test'), closed]);

    expect(Buffer.from(result).toString()).toBe('ok');
    expect(socket.destroyed).toBe(true);
  });

  it('discards an oversized intermediate redirect without consuming its body', async () => {
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response.writeHead(302, { location: '/next', 'content-length': String(2 * 1024 * 1024) });
        response.write(Buffer.alloc(1024));
      } else {
        response.end('ok');
      }
    });

    const result = await fixtureClient().get('test');

    expect(Buffer.from(result).toString()).toBe('ok');
    expect(fixture.server.requests).toHaveLength(2);
  });
});
