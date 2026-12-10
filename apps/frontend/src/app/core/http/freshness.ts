import type { DataFreshness } from '@weather-news/contracts';

import { boolean, field, instant, record } from './decode';

/** Decodes the shared cache-freshness metadata attached to Gateway data. */
export function freshness(value: unknown, path: string): DataFreshness {
  const source = record(value, path);

  return {
    retrievedAt: field(source, 'retrievedAt', instant, path),
    staleAt: field(source, 'staleAt', instant, path),
    isStale: field(source, 'isStale', boolean, path),
  };
}
