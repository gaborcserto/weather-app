export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  retainedUntil: number;
}

export type CacheLookup<T> =
  | { status: 'missing' }
  | { status: 'fresh' | 'expired'; value: T; expiresAt: number };
