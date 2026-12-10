import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export type ThemePreference = 'system' | 'light' | 'dark';

/** Theme state applied to the document; persistence is handled by PreferencesSync. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  readonly preference = signal<ThemePreference>('system');

  constructor() {
    this.apply(this.preference());
  }

  setPreference(preference: ThemePreference): void {
    this.preference.set(preference);
    this.apply(preference);
  }

  private apply(preference: ThemePreference): void {
    if (preference === 'system') {
      delete this.document.documentElement.dataset['theme'];
    } else {
      this.document.documentElement.dataset['theme'] = preference;
    }
  }
}
