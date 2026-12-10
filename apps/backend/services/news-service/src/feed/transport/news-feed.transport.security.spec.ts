import { request } from 'node:https';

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

describe('News transport destination and TLS verification', () => {
  const fixture = useTransportFixture({ trusted: false });

  it('pins the validated answer and retains TLS hostname verification', async () => {
    fixture.server.trustFeedCertificate();

    const result = await fixtureClient().get('test');

    expect(Buffer.from(result).toString()).toBe('ok');
    expect(fixture.server.serverNames).toEqual(['feed.test']);
    expect(fixture.dns).toHaveBeenCalledTimes(1);
    expect(fixture.dns).toHaveBeenCalledWith('feed.test', { all: true, order: 'verbatim' });
  });

  it('rejects mixed DNS answers before connecting', async () => {
    fixture.dns.mockResolvedValue([
      { address: '127.0.0.1', family: 4 },
      { address: '10.0.0.1', family: 4 },
    ]);

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'INVALID_DESTINATION',
    });

    expect(request).not.toHaveBeenCalled();
  });

  it('rejects an untrusted certificate', async () => {
    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
  });

  it('rejects a trusted certificate for a different hostname', async () => {
    fixture.server.trustFeedCertificate();

    await expect(fixtureClient({ hostname: 'wrong.test' }).get('test')).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
  });

  it('rejects an expired certificate signed by the trusted fixture CA', async () => {
    fixture.server.trustFeedCertificate();
    fixture.server.presentCertificate('expired');

    await expect(fixtureClient().get('test')).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
  });

  it('closes the accepted socket after a TLS hostname failure', async () => {
    fixture.server.trustFeedCertificate();
    const closed = fixture.server.nextClosedConnection();

    const rejected = expect(
      fixtureClient({ hostname: 'wrong.test' }).get('test'),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    const [socket] = await Promise.all([closed, rejected]);

    expect(socket.destroyed).toBe(true);
  });
});
