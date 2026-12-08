import { httpCachePolicy } from './http-cache-policy';

const now = Date.parse('2026-01-01T00:00:00Z');

describe('shared HTTP cache policy', () => {
  it('bounds explicit freshness and accounts for age', () => {
    expect(httpCachePolicy({ 'cache-control': 'max-age=3600', age: '20' }, now)).toEqual({
      retain: true,
      freshForMs: 900_000,
      staleForMs: 0,
    });
    expect(httpCachePolicy({ 'cache-control': 'max-age=60', age: '20' }, now).freshForMs).toBe(
      40_000,
    );
  });

  it.each(['no-store', 'private', 'max-age=1, max-age=2', 'max-age=broken'])(
    'does not serve an unsafe policy %s as fresh',
    (control) => {
      const policy = httpCachePolicy({ 'cache-control': control }, now);

      expect(policy.freshForMs).toBe(0);
      expect(policy.staleForMs).toBe(0);
    },
  );

  it('rejects varying representations and requires validation for no-cache', () => {
    expect(httpCachePolicy({ vary: 'Accept-Language' }, now).retain).toBe(false);
    expect(httpCachePolicy({ 'cache-control': 'no-cache, max-age=60' }, now)).toEqual({
      retain: true,
      freshForMs: 0,
      staleForMs: 0,
    });
  });

  it('honors expiry and prohibits stale reuse when revalidation is mandatory', () => {
    const expires = new Date(now + 20_000).toUTCString();
    expect(httpCachePolicy({ expires }, now).freshForMs).toBe(20_000);
    expect(
      httpCachePolicy({ 'cache-control': 'max-age=10, stale-if-error=30, must-revalidate' }, now)
        .staleForMs,
    ).toBe(0);
  });

  it('uses shared s-maxage, includes response delay, and respects header case', () => {
    expect(
      httpCachePolicy({ 'Cache-Control': 'MAX-AGE=600, S-MAXAGE=30', Age: '5' }, now, now - 2_000),
    ).toEqual({ retain: true, freshForMs: 23_000, staleForMs: 0 });
  });

  it('does not use invalid age, duplicate header names or unbounded numbers as fresh', () => {
    expect(httpCachePolicy({ 'cache-control': 'max-age=60', age: 'broken' }, now).freshForMs).toBe(
      0,
    );
    expect(
      httpCachePolicy({ 'cache-control': 'max-age=60', 'Cache-Control': 'no-store' }, now).retain,
    ).toBe(false);
    expect(
      httpCachePolicy({ 'cache-control': 'max-age=999999999999999999999999' }, now).freshForMs,
    ).toBe(0);
  });

  it('accounts for Date and rejects stale reuse without explicit freshness', () => {
    const date = new Date(now - 8_000).toUTCString();
    expect(httpCachePolicy({ date, 'cache-control': 'max-age=10' }, now).freshForMs).toBe(2_000);
    expect(httpCachePolicy({ 'cache-control': 'stale-if-error=60' }, now).staleForMs).toBe(0);
  });

  it('permits a bounded stale window only when the origin permits it', () => {
    expect(httpCachePolicy({ 'cache-control': 'max-age=10, stale-if-error=30' }, now)).toEqual({
      retain: true,
      freshForMs: 10_000,
      staleForMs: 30_000,
    });
    expect(
      httpCachePolicy({ 'cache-control': 'max-age=0, stale-if-error=60', age: '90' }, now)
        .staleForMs,
    ).toBe(0);
  });
});
