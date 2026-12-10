import { setImmediate } from 'node:timers/promises';

import { describe, expect, it, vi } from 'vitest';

import { holdLookups } from './fixtures/dns-fixture';
import { fixtureClient, useTransportFixture } from './fixtures/transport-fixture';
import type { NewsFeedClient } from './news-feed.client';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));
vi.mock('node:https', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:https')>()),
  request: vi.fn(),
}));
vi.mock('./public-address', () => ({
  isPublicAddress: (address: string) => address === '127.0.0.1',
}));

function outcome(client: NewsFeedClient, signal?: AbortSignal): Promise<string> {
  return client.get('test', signal).then(
    () => 'success',
    (error: unknown) => (error instanceof Error ? error.message : 'error'),
  );
}

describe('News transport capacity and recovery', () => {
  const fixture = useTransportFixture();

  it('bounds active retrievals and pending work and releases capacity on cancellation', async () => {
    fixture.server.respond(() => {});
    const client = fixtureClient();
    const controllers = Array.from({ length: 15 }, () => new AbortController());

    const results = controllers.map((controller) => outcome(client, controller.signal));
    const outcomes = Promise.all(results);

    try {
      await fixture.server.waitForRequests(4);

      expect(fixture.server.requests).toHaveLength(4);
      expect(await results[14]).toBe('CAPACITY');
    } finally {
      controllers.forEach((controller) => controller.abort());
      await outcomes;
    }

    expect((await outcomes).slice(0, 14)).toEqual(Array(14).fill('CANCELLED'));

    fixture.server.respond((response) => response.end('ok'));
    const recovered = await client.get('test');

    expect(Buffer.from(recovered).toString()).toBe('ok');
  });

  it('retains DNS capacity after cancellation until outstanding lookups settle', async () => {
    const pending = holdLookups(4);
    fixture.dns.mockImplementation(pending.lookup);
    const client = fixtureClient();
    const active = Array.from({ length: 4 }, () => new AbortController());
    const queued = Array.from({ length: 4 }, () => new AbortController());

    const first = active.map((controller) => outcome(client, controller.signal));
    const second: Promise<string>[] = [];

    try {
      await pending.waitForEntry(Promise.race(first));

      expect(fixture.dns).toHaveBeenCalledTimes(4);

      active.forEach((controller) => controller.abort());
      expect(await Promise.all(first)).toEqual(Array(4).fill('CANCELLED'));

      second.push(...queued.map((controller) => outcome(client, controller.signal)));
      // Allow the second batch to reach DNS admission before cancelling it.
      await setImmediate();

      expect(fixture.dns).toHaveBeenCalledTimes(4);

      queued.forEach((controller) => controller.abort());

      expect(await Promise.all(second)).toEqual(Array(4).fill('CANCELLED'));
      expect(fixture.dns).toHaveBeenCalledTimes(4);
      expect(fixture.server.requests).toHaveLength(0);
    } finally {
      active.forEach((controller) => controller.abort());
      queued.forEach((controller) => controller.abort());
      await pending.release();
      await Promise.all([...first, ...second]);
    }

    const recovered = await client.get('test');

    expect(Buffer.from(recovered).toString()).toBe('ok');
  });

  it('expires queued operations without connecting and recovers after late DNS', async () => {
    const pending = holdLookups(4);
    fixture.dns.mockImplementation(pending.lookup);
    const client = fixtureClient();

    const results = Array.from({ length: 5 }, () => outcome(client));

    try {
      expect(await Promise.all(results)).toEqual(Array(5).fill('TIMEOUT'));
      expect(fixture.dns).toHaveBeenCalledTimes(4);
      expect(fixture.server.requests).toHaveLength(0);
    } finally {
      await pending.release();
    }

    const recovered = await client.get('test');

    expect(Buffer.from(recovered).toString()).toBe('ok');
  }, 7000);

  it('handles a late DNS rejection after cancellation and recovers', async () => {
    const pending = holdLookups(1, new Error('fixture DNS failure'));
    fixture.dns.mockImplementationOnce(pending.lookup);
    const controller = new AbortController();
    const client = fixtureClient();

    const cancelled = expect(client.get('test', controller.signal)).rejects.toMatchObject({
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

    const recovered = await client.get('test');

    expect(Buffer.from(recovered).toString()).toBe('ok');
  });
});
