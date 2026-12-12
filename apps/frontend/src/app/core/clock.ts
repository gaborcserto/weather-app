import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

import type { TimeReading } from './machine-readable';

/**
 * One shared minute clock for every local-time display. It schedules a single timer aligned to the
 * next minute boundary and resynchronizes when the document becomes visible again.
 */
@Injectable({ providedIn: 'root' })
export class Clock {
  private readonly document = inject(DOCUMENT);
  private readonly state = signal(Date.now());
  private timer: ReturnType<typeof setTimeout> | undefined;
  readonly now = this.state.asReadonly();

  constructor() {
    const resync = () => {
      if (this.document.visibilityState !== 'hidden') {
        this.tick();
      }
    };

    this.schedule();
    this.document.addEventListener('visibilitychange', resync);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.document.removeEventListener('visibilitychange', resync);
    });
  }

  private tick(): void {
    this.state.set(Date.now());
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    const untilNextMinute = 60_000 - (Date.now() % 60_000);
    this.timer = setTimeout(() => this.tick(), untilNextMinute + 50);
  }
}

/** Formats an instant in an IANA zone; returns null for an unknown or invalid zone instead of guessing. */
export function formatLocalTime(
  instant: number,
  timeZone: string | null,
  locale: string,
): string | null {
  if (!timeZone) {
    return null;
  }

  try {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).format(instant);
  } catch {
    return null;
  }
}

/** The local time of an instant with the instant itself, in UTC, as its machine-readable value. */
export function localTimeReading(
  instant: number,
  timeZone: string | null,
  locale: string,
): TimeReading | null {
  const text = formatLocalTime(instant, timeZone, locale);

  return text === null ? null : { text, datetime: new Date(instant).toISOString() };
}

/** Gregorian date (YYYY-MM-DD) of an instant in an IANA zone, or null for an invalid zone. */
export function localDate(instant: number, timeZone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone,
    }).formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes): string | undefined =>
      parts.find((item) => item.type === type)?.value;

    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return null;
  }
}
