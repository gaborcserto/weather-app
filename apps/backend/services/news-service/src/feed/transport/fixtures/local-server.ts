import { once } from 'node:events';
import { Socket, type Server } from 'node:net';

function bindLoopback(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    const listening = () => {
      server.off('error', failed);
      resolve();
    };
    const failed = (error: unknown) => {
      server.off('listening', listening);
      server.off('error', failed);
      reject(error);
    };

    server.once('listening', listening);
    server.once('error', failed);

    try {
      server.listen(0, '127.0.0.1');
    } catch (error) {
      failed(error);
    }
  });
}

export async function listenLocally(server: Server) {
  const sockets = new Set<Socket>();
  const observation = new AbortController();
  const trackSocket = (socket: Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  };

  async function close(): Promise<void> {
    observation.abort();
    const closed = new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });

    for (const socket of sockets) {
      socket.destroy();
    }

    try {
      await closed;
    } finally {
      server.off('connection', trackSocket);
    }
  }

  server.prependListener('connection', trackSocket);

  try {
    await bindLoopback(server);
  } catch (error) {
    server.off('connection', trackSocket);

    throw error;
  }

  const address = server.address();

  if (!address || typeof address === 'string') {
    await close();

    throw new Error('Missing local server address');
  }

  return {
    port: address.port,
    signal: observation.signal,
    close,

    async nextClosedConnection(): Promise<Socket> {
      const signal = AbortSignal.any([observation.signal, AbortSignal.timeout(4000)]);
      const [socket]: unknown[] = await once(server, 'connection', { signal });

      if (!(socket instanceof Socket)) {
        throw new Error('Missing local server socket');
      }

      await once(socket, 'close', { signal });

      return socket;
    },
  };
}
