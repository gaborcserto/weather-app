import { describe, expect, it } from 'vitest';

import { holidaysConfig } from './holidays.config';

describe('holidays cache configuration', () => {
  it('defaults to one day freshness and thirty days retention', () => {
    expect(holidaysConfig({})).toMatchObject({
      ttlMs: 86400000,
      retentionMs: 2592000000,
      capacity: 500,
    });
  });

  it('validates retention and numeric limits', () => {
    expect(() =>
      holidaysConfig({ HOLIDAYS_CACHE_TTL_MS: '100', HOLIDAYS_CACHE_RETENTION_MS: '99' }),
    ).toThrow();
    expect(() => holidaysConfig({ HOLIDAYS_CACHE_MAX_ENTRIES: '0' })).toThrow();
    expect(() => holidaysConfig({ HOLIDAYS_CACHE_TTL_MS: '2ms' })).toThrow();
  });
});
