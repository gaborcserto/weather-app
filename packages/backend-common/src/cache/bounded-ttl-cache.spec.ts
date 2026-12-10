import { describe, expect, it } from 'vitest';

import { BoundedTtlCache } from './bounded-ttl-cache';

describe('BoundedTtlCache', () => {
  it('rejects invalid capacity', () => {
    expect(() => new BoundedTtlCache(0)).toThrow('Invalid cache capacity');
  });

  it('evicts the least recently used entry at capacity', () => {
    const cache = new BoundedTtlCache<string>(2, () => 0);
    cache.set('a', 'A', 5, 20);
    cache.set('b', 'B', 5, 20);
    cache.lookup('a');

    cache.set('c', 'C', 5, 20);

    expect(cache.lookup('b').status).toBe('missing');
    expect(cache.lookup('a')).toMatchObject({ status: 'fresh', value: 'A' });
  });

  it('retains expired entries until the retention deadline', () => {
    let now = 0;
    const cache = new BoundedTtlCache<string>(1, () => now);
    cache.set('a', 'A', 5, 20);

    now = 5;

    expect(cache.lookup('a')).toMatchObject({ status: 'expired', value: 'A' });

    now = 20;

    expect(cache.lookup('a').status).toBe('missing');
  });

  it('removes one entry without disturbing other retained entries', () => {
    const cache = new BoundedTtlCache<string>(2, () => 0);
    cache.set('a', 'A', 5, 20);
    cache.set('b', 'B', 5, 20);

    cache.delete('a');

    expect(cache.lookup('a').status).toBe('missing');
    expect(cache.lookup('b')).toMatchObject({ status: 'fresh', value: 'B' });
  });
});
