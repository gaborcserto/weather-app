import type { CacheEntry, CacheLookup } from './cache.types';

export class BoundedTtlCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly capacity: number,
    private readonly now: () => number = Date.now,
  ) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new Error('Invalid cache capacity');
    }
  }

  lookup(key: string): CacheLookup<T> {
    this.cleanup();
    const entry = this.entries.get(key);

    if (!entry) {
      return { status: 'missing' };
    }

    this.entries.delete(key);
    this.entries.set(key, entry);

    return { status: this.now() < entry.expiresAt ? 'fresh' : 'expired', ...entry };
  }

  set(key: string, value: T, ttlMs: number, retentionMs: number): void {
    const now = this.now();

    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: now + ttlMs, retainedUntil: now + retentionMs });

    while (this.entries.size > this.capacity) {
      this.entries.delete(this.entries.keys().next().value as string);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  private cleanup(): void {
    const now = this.now();

    for (const [key, entry] of this.entries) {
      if (now >= entry.retainedUntil) {
        this.entries.delete(key);
      }
    }
  }
}
