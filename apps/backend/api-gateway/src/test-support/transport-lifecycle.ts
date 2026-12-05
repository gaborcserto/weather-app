import { once } from 'node:events';
import type { Server, Socket } from 'node:net';

export type Cleanup = () => void | Promise<void>;

export async function withCleanup(run: (register: (cleanup: Cleanup) => void) => Promise<void>) {
  const cleanups: Cleanup[] = [];
  const errors: unknown[] = [];

  try {
    await run((cleanup) => cleanups.push(cleanup));
  } catch (error) {
    errors.push(error);
  } finally {
    for (const cleanup of cleanups.reverse()) {
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            Promise.resolve().then(cleanup),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error('Cleanup timed out')), 3000);
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      } catch (error) {
        errors.push(error);
      }
    }
  }

  if (errors.length) {
    throw new AggregateError(errors, 'Transport test or cleanup failed');
  }
}

// Register before listen so a listener that starts after teardown is closed too.
export function registerServerCleanup(server: Server, register: (cleanup: Cleanup) => void): void {
  const sockets = new Set<Socket>();
  let cleaning = false;
  let started = server.listening;
  let closed = false;

  const onListening = () => {
    started = true;

    if (cleaning) {
      server.close();
    }
  };

  const onConnection = (socket: Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));

    if (cleaning) {
      socket.destroy();
    }
  };

  const onClose = () => {
    closed = true;
    server.off('connection', onConnection);
    server.off('listening', onListening);
  };

  server.on('connection', onConnection);
  server.once('listening', onListening);
  server.once('close', onClose);

  register(async () => {
    cleaning = true;

    for (const socket of sockets) {
      socket.destroy();
    }

    if (started && !closed) {
      const stopped = once(server, 'close', { signal: AbortSignal.timeout(2500) });

      if (server.listening) {
        server.close();
      }

      await stopped;
    }
  });
}

type StartupResult = { error: Error } | { error: null };

export function observeStartup(server: Server) {
  const settled = new Promise<StartupResult>((resolve) => {
    const onListening = () => {
      server.off('error', onError);
      resolve({ error: null });
    };

    const onError = (error: Error) => {
      server.off('listening', onListening);
      resolve({ error });
    };

    server.once('listening', onListening);
    server.once('error', onError);
  });

  async function ready(signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      throw signal.reason;
    }

    let onAbort: () => void = () => undefined;

    const canceled = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });

    try {
      const result = await Promise.race([settled, canceled]);
      if (result.error) {
        throw result.error;
      }
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  return { ready, settled };
}

export function portOf(server: Server): number {
  const address = server.address();
  if (!address || typeof address === 'string' || address.address !== '127.0.0.1') {
    throw new Error('Expected a bound loopback server');
  }

  return address.port;
}
