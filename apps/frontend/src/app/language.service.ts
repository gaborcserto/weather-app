import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

import { en, MessageKey, Messages } from './i18n/messages.en';
import { hu } from './i18n/messages.hu';

export type Language = 'en' | 'hu';

const messages: Readonly<Record<Language, Messages>> = { en, hu };

/** Replaces each {name} placeholder with its value; unknown placeholders are kept. */
export function formatMessage(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? String(values[name]) : placeholder,
  );
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  private readonly chosenState = signal<Language | null>(null);
  /** The user's explicit choice, persisted by preferences; null follows the browser language. */
  readonly chosen = this.chosenState.asReadonly();
  readonly language = computed(() => this.chosenState() ?? this.browserLanguage());
  readonly text = computed(() => messages[this.language()]);

  constructor() {
    this.apply();
  }

  /** Returns the localized message with each {name} placeholder replaced by its value. */
  format(key: MessageKey, values: Readonly<Record<string, string | number>>): string {
    return formatMessage(this.text()[key], values);
  }

  setLanguage(language: Language): void {
    this.chosenState.set(language);
    this.apply();
  }

  private apply(): void {
    this.document.documentElement.lang = this.language();
  }

  private browserLanguage(): Language {
    return this.document.defaultView?.navigator.language.toLowerCase().startsWith('hu')
      ? 'hu'
      : 'en';
  }
}
