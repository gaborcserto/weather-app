import type { ServerResponse } from 'node:http';

import { describe, expect, it, vi } from 'vitest';

import { fixtureClient, useTransportFixture } from './fixtures/transport-fixture';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
vi.mock('node:https', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:https')>()),
  request: vi.fn(),
}));
vi.mock('./public-address', () => ({
  isPublicAddress: (address: string) => address === '127.0.0.1',
}));

const maxBytes = 1024 * 1024;

describe('News transport response validation', () => {
  const fixture = useTransportFixture();

  it.each([
    {
      mode: 'compressed',
      code: 'INVALID_RESPONSE',
      respond: (response: ServerResponse) =>
        response.writeHead(200, { 'content-encoding': 'gzip' }).end('x'),
    },
    {
      mode: 'oversized declared',
      code: 'TOO_LARGE',
      respond: (response: ServerResponse) =>
        response.writeHead(200, { 'content-length': String(maxBytes + 1) }).end(),
    },
    {
      mode: 'oversized streamed',
      code: 'TOO_LARGE',
      respond: (response: ServerResponse) =>
        response.writeHead(200).end(Buffer.alloc(maxBytes + 1)),
    },
  ])('rejects a $mode response', async ({ code, respond }) => {
    fixture.server.respond(respond);

    await expect(fixtureClient().get('test')).rejects.toMatchObject({ code });
  });

  it('accepts a response exactly at the byte limit', async () => {
    fixture.server.respond((response) => response.end(Buffer.alloc(maxBytes)));

    const result = await fixtureClient().get('test');

    expect(result.byteLength).toBe(maxBytes);
  });

  it('rejects a response shorter than its declared length', async () => {
    fixture.server.respond((response) =>
      response.writeHead(200, { 'content-length': '100' }).end('short'),
    );

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('does not expose surplus bytes or contaminate a subsequent response', async () => {
    fixture.server.respond((response, number) => {
      if (number === 1) {
        response.writeHead(200, { 'content-length': '2' }).end('okEXTRA');
      } else {
        response.end('ok');
      }
    });

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });

    const second = await fixtureClient().get('test');

    expect(Buffer.from(second).toString()).toBe('ok');
  });
});
