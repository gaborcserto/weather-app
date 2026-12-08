import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { join } from 'node:path';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';

import { listenLocally } from './local-server';

type FeedReply = (response: ServerResponse, requestNumber: number) => void;

const certificatePaths = {
  feed: join(__dirname, 'test-cert.pem'),
  other: join(__dirname, 'other-cert.pem'),
  expired: join(__dirname, 'expired-cert.pem'),
};
const key = readFileSync(join(__dirname, 'test-key.pem'));

export async function startHttpsFixture() {
  const originalCAs = getCACertificates('default');
  const requests: IncomingHttpHeaders[] = [];
  const serverNames: Array<string | false | null | undefined> = [];
  let reply: FeedReply = (response) => response.end('ok');

  const server = createServer(
    { cert: readFileSync(certificatePaths.feed), key },
    (request, response) => {
      requests.push(request.headers);
      reply(response, requests.length);
    },
  );
  server.on('secureConnection', (socket) => serverNames.push(socket.servername));

  const listener = await listenLocally(server);

  return {
    port: listener.port,
    get requests(): readonly IncomingHttpHeaders[] {
      return requests;
    },
    get serverNames(): ReadonlyArray<string | false | null | undefined> {
      return serverNames;
    },
    nextClosedConnection: listener.nextClosedConnection,

    trustFeedCertificate() {
      setDefaultCACertificates([...originalCAs, readFileSync(certificatePaths.feed, 'utf8')]);
    },

    presentCertificate(name: 'expired' | 'other') {
      server.setSecureContext({ cert: readFileSync(certificatePaths[name]), key });
    },

    respond(handler: FeedReply) {
      reply = handler;
    },

    async waitForRequests(count: number): Promise<void> {
      const signal = AbortSignal.any([listener.signal, AbortSignal.timeout(4000)]);

      while (requests.length < count) {
        await once(server, 'request', { signal });
      }
    },

    async close(): Promise<void> {
      try {
        await listener.close();
      } finally {
        setDefaultCACertificates(originalCAs);
      }
    },
  };
}
