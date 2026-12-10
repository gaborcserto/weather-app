import { Injectable, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

import { en, MessageKey } from '../i18n/messages.en';
import { LanguageService } from '../language.service';

/**
 * Route `title` values name a message. The application title stands alone; any other page name is
 * shown as "page | application". The document title follows language changes. Routes without a
 * title, such as the error page, set their own.
 */
@Injectable({ providedIn: 'root' })
export class LocalizedTitleStrategy extends TitleStrategy {
  private readonly locale = inject(LanguageService);
  private readonly page = signal<MessageKey | undefined>(undefined);

  constructor() {
    super();
    const title = inject(Title);

    effect(() => {
      const page = this.page();

      if (page) {
        title.setTitle(this.render(page));
      }
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const key = this.buildTitle(snapshot);

    if (key !== undefined && !isMessageKey(key)) {
      throw new Error(`Route title "${key}" is not a message key`);
    }

    this.page.set(key);
  }

  private render(page: MessageKey): string {
    const name = this.locale.text()[page];

    return page === 'appTitle' ? name : this.locale.format('pageTitle', { page: name });
  }
}

function isMessageKey(value: string): value is MessageKey {
  return Object.hasOwn(en, value);
}
