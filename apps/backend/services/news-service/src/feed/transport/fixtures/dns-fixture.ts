import type { LookupAddress } from 'node:dns';
import { setImmediate } from 'node:timers/promises';

import { deferred } from './deferred';

export const loopback = Object.freeze({ address: '127.0.0.1', family: 4 });

export function holdLookups(expected = 1, failure?: Error) {
  const entered = deferred();
  const gate = deferred();
  let calls = 0;

  return {
    async waitForEntry(request: Promise<unknown>): Promise<void> {
      await Promise.race([
        entered.settled,
        request.then(() => {
          throw new Error('Request completed before the pending DNS fixture was reached');
        }),
      ]);
    },

    async release(): Promise<void> {
      gate.release();
      // Allow the caller's lookup and limiter continuations to observe settlement.
      await setImmediate();
    },

    async lookup(): Promise<LookupAddress[]> {
      calls++;

      if (calls === expected) {
        entered.release();
      }

      await gate.settled;

      if (failure) {
        throw failure;
      }

      return [loopback];
    },
  };
}
