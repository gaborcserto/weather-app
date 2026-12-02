import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export type ThemePreference = 'system' | 'light' | 'dark';
const STORAGE_KEY = 'weather-app.theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly preference = signal<ThemePreference>(this.readPreference());

  constructor() {
    this.apply(this.preference());
  }

  setPreference(preference: ThemePreference): void {
    this.preference.set(preference);
    this.apply(preference);

    try {
      if (preference === 'system') {
        this.document.defaultView?.localStorage.removeItem(STORAGE_KEY);
      } else {
        this.document.defaultView?.localStorage.setItem(STORAGE_KEY, preference);
      }
    } catch {
      // Storage can be unavailable in private or restricted browsing contexts.
    }
  }

  private readPreference(): ThemePreference {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);

      return stored === 'light' || stored === 'dark' ? stored : 'system';
    } catch {
      return 'system';
    }
  }

  private apply(preference: ThemePreference): void {
    if (preference === 'system') {
      delete this.document.documentElement.dataset['theme'];
    } else {
      this.document.documentElement.dataset['theme'] = preference;
    }
  }
}
