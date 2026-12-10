import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { describe, expect, it } from 'vitest';

import { startHttpsFixture } from './fixtures/https-fixture';
import { listenLocally } from './fixtures/local-server';

const runChild = promisify(execFile);

describe('News transport environment proxy isolation', () => {
  it('does not use the global environment proxy for the pinned client', async () => {
    const feed = await startHttpsFixture();

    try {
      let proxyConnections = 0;
      const proxy = createServer((socket) => {
        proxyConnections++;
        socket.destroy();
      });
      const listener = await listenLocally(proxy);

      try {
        const proxyUrl = 'http://127.0.0.1:' + listener.port;
        const script = join(__dirname, 'fixtures', 'proxy-child.cjs');

        await runChild(process.execPath, [script, String(feed.port)], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            NODE_USE_ENV_PROXY: '1',
            HTTPS_PROXY: proxyUrl,
            https_proxy: proxyUrl,
            NO_PROXY: '',
            no_proxy: '',
            NODE_EXTRA_CA_CERTS: join(__dirname, 'fixtures', 'test-cert.pem'),
          },
          timeout: 5000,
          killSignal: 'SIGKILL',
        });

        expect(proxyConnections).toBe(0);
        expect(feed.requests).toHaveLength(1);
      } finally {
        await listener.close();
      }
    } finally {
      await feed.close();
    }
  }, 7000);
});
