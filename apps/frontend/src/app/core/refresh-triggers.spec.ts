import { TestBed } from '@angular/core/testing';
import { Subject, Subscription } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isStale, RefreshSchedule, RefreshTriggers } from './refresh-triggers';

const CADENCE_MS = 60_000;
const START = new Date('2026-12-09T10:00:00Z');

let visibility: DocumentVisibilityState = 'visible';
let subscription: Subscription | undefined;

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
});

afterEach(() => {
  subscription?.unsubscribe();
  Reflect.deleteProperty(document, 'visibilityState');
  vi.useRealTimers();
});

/** Counts the triggers of a schedule with the given overrides. */
function watch(overrides: Partial<RefreshSchedule> = {}): { count: () => number } {
  let triggers = 0;
  const schedule: RefreshSchedule = {
    cadenceMs: CADENCE_MS,
    loadedAt: () => Date.now(),
    retries: new Subject<void>(),
    ...overrides,
  };

  subscription = TestBed.inject(RefreshTriggers)
    .watch(schedule)
    .subscribe(() => triggers++);

  return { count: () => triggers };
}

function setVisibility(state: DocumentVisibilityState): void {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('isStale', () => {
  it('treats data as stale from one full cadence after loading', () => {
    expect(isStale(START.getTime() - CADENCE_MS + 1, CADENCE_MS)).toBe(false);
    expect(isStale(START.getTime() - CADENCE_MS, CADENCE_MS)).toBe(true);
  });
});

describe('refresh triggers', () => {
  it('triggers at once unless current data makes the first load unnecessary', () => {
    expect(watch().count()).toBe(1);

    subscription?.unsubscribe();

    expect(watch({ immediate: false }).count()).toBe(0);
  });

  it('triggers on the cadence only while the page is visible', async () => {
    const triggers = watch();

    await vi.advanceTimersByTimeAsync(CADENCE_MS);

    expect(triggers.count()).toBe(2);

    visibility = 'hidden';
    await vi.advanceTimersByTimeAsync(CADENCE_MS);

    expect(triggers.count()).toBe(2);
  });

  it('triggers on return to the page only when the data is stale', () => {
    let loadedAt = Date.now();
    const triggers = watch({ immediate: false, loadedAt: () => loadedAt });

    setVisibility('hidden');
    setVisibility('visible');

    expect(triggers.count()).toBe(0);

    loadedAt -= CADENCE_MS;
    setVisibility('hidden');
    setVisibility('visible');

    expect(triggers.count()).toBe(1);
  });

  it('triggers on retry and on reconnection', () => {
    const retries = new Subject<void>();
    const triggers = watch({ immediate: false, retries });

    retries.next();
    window.dispatchEvent(new Event('online'));

    expect(triggers.count()).toBe(2);
  });
});
