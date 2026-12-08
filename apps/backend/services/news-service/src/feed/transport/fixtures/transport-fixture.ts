import type { LookupAddress, LookupAllOptions } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';

import { NewsSourceRegistry } from '../../../sources/news-source.registry';
import { NewsFeedClient } from '../news-feed.client';
import { loopback } from './dns-fixture';
import { startHttpsFixture } from './https-fixture';

type SourceOptions = {
  hostname?: string;
  redirectHosts?: readonly string[];
  cachePolicy?: 'no-store' | 'revalidate';
};

const lookupAll: (hostname: string, options: LookupAllOptions) => Promise<LookupAddress[]> = lookup;

export function fixtureRegistry({
  hostname = 'feed.test',
  redirectHosts = [],
  cachePolicy = 'no-store',
}: SourceOptions = {}) {
  return new NewsSourceRegistry([
    {
      id: 'test',
      name: 'Test',
      language: 'en',
      category: null,
      region: 'global',
      feedUrl: `https://${hostname}/`,
      redirectHosts,
      enabled: true,
      cachePolicy,
    },
  ]);
}

export function fixtureClient(options?: SourceOptions) {
  return new NewsFeedClient(fixtureRegistry(options));
}

export function useTransportFixture({ trusted = true } = {}) {
  const dns = jest.mocked(lookupAll);
  const https = jest.mocked(request);
  const actual = jest.requireActual<typeof import('node:https')>('node:https');
  let server: Awaited<ReturnType<typeof startHttpsFixture>> | undefined;

  function routeTo(port: number): void {
    https.mockImplementation((url, options, callback) => {
      const target = new URL(url);
      target.port = String(port);

      return actual.request(target, options, callback);
    });
  }

  beforeEach(async () => {
    server = await startHttpsFixture();
    routeTo(server.port);
    dns.mockResolvedValue([loopback]);

    if (trusted) {
      server.trustFeedCertificate();
    }
  });

  afterEach(async () => {
    try {
      await server?.close();
    } finally {
      server = undefined;
      dns.mockReset();
      https.mockReset();
    }
  });

  return {
    get server() {
      if (!server) {
        throw new Error('Transport fixture is unavailable');
      }

      return server;
    },
    dns,
    routeTo,
  };
}
