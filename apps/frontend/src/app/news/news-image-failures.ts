import { Injectable, signal } from '@angular/core';

/** Bounds memory on long sessions; the oldest failures are forgotten first. */
const MAX_FAILURES = 200;

// Cards never render a failed address again, so a broken image is requested at most once.
@Injectable({ providedIn: 'root' })
export class NewsImageFailures {
  private readonly failed = signal<ReadonlySet<string>>(new Set());

  readonly urls = this.failed.asReadonly();

  add(url: string): void {
    this.failed.update((current) => {
      if (current.has(url)) {
        return current;
      }

      return new Set([...current, url].slice(-MAX_FAILURES));
    });
  }
}
