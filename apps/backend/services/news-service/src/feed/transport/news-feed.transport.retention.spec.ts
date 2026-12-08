import type { ServerResponse } from 'node:http';

import { deferred } from './fixtures/deferred';
import { holdLookups } from './fixtures/dns-fixture';
import { fixtureClient, useTransportFixture } from './fixtures/transport-fixture';

const validators = {
  etag: '"version"',
  'last-modified': 'Sun, 06 Dec 2026 12:00:00 GMT',
};
const revalidate = { cachePolicy: 'revalidate' } as const;

jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));
jest.mock('node:https', () => ({
  ...jest.requireActual<typeof import('node:https')>('node:https'),
  request: jest.fn(),
}));
jest.mock('./public-address', () => ({
  isPublicAddress: (address: string) => address === '127.0.0.1',
}));

function sendVersion(response: ServerResponse): void {
  response.writeHead(200, validators).end('ok');
}

describe('News transport retention and validator ownership', () => {
  const fixture = useTransportFixture();

  beforeEach(() => {
    fixture.server.respond(sendVersion);
  });

  it('issues authorized validators and distinguishes 304', async () => {
    const client = fixtureClient(revalidate);

    const first = await client.get('test');

    expect(first.validator).toBeDefined();

    fixture.server.respond((response) => response.writeHead(304, validators).end());

    const result = await client.get('test', undefined, first.validator);

    expect(result.status).toBe(304);
    expect(fixture.server.requests[1]?.['if-none-match']).toBe('"version"');
    expect(fixture.server.requests[1]?.['if-modified-since']).toBe('Sun, 06 Dec 2026 12:00:00 GMT');
  });

  it('rejects forged validators and does not issue them for no-store sources or responses', async () => {
    const restricted = fixtureClient();

    expect((await restricted.get('test')).validator).toBeUndefined();
    await expect(restricted.get('test', undefined, {})).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });

    fixture.server.respond((response) =>
      response.writeHead(200, { ...validators, 'cache-control': 'no-store' }).end('ok'),
    );
    const authorized = fixtureClient(revalidate);

    const result = await authorized.get('test');

    expect(result.validator).toBeUndefined();
    expect(result.headers.etag).toBeUndefined();
  });

  it('does not forward original representation validators to a redirect target', async () => {
    const client = fixtureClient(revalidate);
    const first = await client.get('test');

    fixture.server.respond((response, number) => {
      if (number === 2) {
        response.writeHead(302, { ...validators, location: '/next' }).end();
      } else {
        response.writeHead(304, validators).end();
      }
    });

    await expect(client.get('test', undefined, first.validator)).rejects.toMatchObject({
      code: 'HTTP_ERROR',
    });

    expect(fixture.server.requests[1]?.['if-none-match']).toBe('"version"');
    expect(fixture.server.requests[2]?.['if-none-match']).toBeUndefined();
  });

  it('revokes an existing token when a response becomes no-store', async () => {
    const client = fixtureClient(revalidate);

    const first = await client.get('test');

    expect(first.validator).toBeDefined();

    fixture.server.respond((response) =>
      response.writeHead(304, { ...validators, 'cache-control': 'no-store' }).end(),
    );

    const response = await client.get('test', undefined, first.validator);

    expect(response.validator).toBeUndefined();
    expect(response.headers.etag).toBeUndefined();

    await expect(client.get('test', undefined, first.validator)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('rejects oversized cache directives and revokes all prior source tokens', async () => {
    const client = fixtureClient(revalidate);

    const first = await client.get('test');
    const second = await client.get('test');

    expect(first.validator).toBeDefined();
    expect(second.validator).toBeDefined();

    fixture.server.respond((response) =>
      response
        .writeHead(200, { ...validators, 'cache-control': 'x'.repeat(2050) + ', no-store' })
        .end('ok'),
    );

    await expect(client.get('test')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });

    fixture.server.respond(sendVersion);

    await expect(client.get('test', undefined, first.validator)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
    await expect(client.get('test', undefined, second.validator)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('does not send a validator revoked while DNS is pending', async () => {
    const client = fixtureClient(revalidate);
    const first = await client.get('test');
    const pending = holdLookups();
    fixture.dns.mockImplementationOnce(pending.lookup);

    const revoked = expect(client.get('test', undefined, first.validator)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });

    try {
      await pending.waitForEntry(revoked);
      fixture.server.respond((response) =>
        response.writeHead(200, { ...validators, 'cache-control': 'no-store' }).end('ok'),
      );
      await client.get('test');

      await pending.release();
      await revoked;

      expect(fixture.server.requests).toHaveLength(2);
    } finally {
      await pending.release();
      await Promise.allSettled([revoked]);
    }
  });

  it('does not retain validators for Vary star', async () => {
    fixture.server.respond((response) =>
      response.writeHead(200, { ...validators, vary: '*' }).end('ok'),
    );

    const result = await fixtureClient(revalidate).get('test');

    expect(result.validator).toBeUndefined();
  });

  it('does not reissue validators from an older response after no-store revocation', async () => {
    const body = deferred();
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response.writeHead(200, validators).flushHeaders();
        void body.settled.then(() => {
          if (!response.destroyed) {
            response.end('ok');
          }
        });
      } else {
        response.writeHead(200, { ...validators, 'cache-control': 'no-store' }).end('ok');
      }
    });
    const client = fixtureClient(revalidate);

    const first = client.get('test');

    try {
      await Promise.race([
        fixture.server.waitForRequests(1),
        first.then(() => {
          throw new Error('Older response completed before its body was released');
        }),
      ]);

      expect((await client.get('test')).validator).toBeUndefined();

      body.release();

      expect((await first).validator).toBeUndefined();
    } finally {
      body.release();
      await Promise.allSettled([first]);
    }
  });

  it('evicts the oldest validator after the bounded capacity is exceeded', async () => {
    const client = fixtureClient(revalidate);

    const first = await client.get('test');
    let newest = first;

    for (let i = 0; i < 250; i++) {
      const batch = await Promise.all(Array.from({ length: 4 }, () => client.get('test')));
      const last = batch.at(-1);

      if (!last) {
        throw new Error('Empty fixture batch');
      }

      newest = last;
    }

    const before = fixture.server.requests.length;

    await expect(client.get('test', undefined, first.validator)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
    expect(fixture.server.requests).toHaveLength(before);

    fixture.server.respond((response) => response.writeHead(304, validators).end());

    expect((await client.get('test', undefined, newest.validator)).status).toBe(304);
  }, 60000);
});
