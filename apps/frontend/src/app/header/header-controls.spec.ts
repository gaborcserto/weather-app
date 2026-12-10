import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';

import { LanguageService } from '../language.service';
import { ThemeService } from '../theme.service';
import { LanguageMenu } from './language-menu';
import { ThemeToggle } from './theme-toggle';

describe('header controls', () => {
  afterEach(() => {
    delete document.documentElement.dataset['theme'];
  });

  it('switches an explicit theme', async () => {
    const fixture = TestBed.createComponent(ThemeToggle);
    const theme = TestBed.inject(ThemeService);
    theme.setPreference('light');
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;

    button.click();
    await fixture.whenStable();

    expect(theme.preference()).toBe('dark');
  });

  it('opens, selects a language and closes with focus restored', async () => {
    const fixture = TestBed.createComponent(LanguageMenu);
    const element = fixture.nativeElement as HTMLElement;
    // Focus is observable only in the document.
    document.body.append(element);
    onTestFinished(() => element.remove());
    await fixture.whenStable();
    const trigger = element.querySelector<HTMLButtonElement>('.trigger');

    if (!trigger) {
      throw new Error('Missing language trigger');
    }

    trigger.click();
    await fixture.whenStable();

    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    const option = element.querySelector<HTMLButtonElement>('.language-option');

    if (!option) {
      throw new Error('Missing language option');
    }

    option.focus();
    option.click();
    await fixture.whenStable();

    expect(TestBed.inject(LanguageService).language()).toBe('hu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('.options')?.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(trigger);
    expect(
      [...element.querySelectorAll('.language-option.selected')].map((selected) =>
        selected.textContent?.trim(),
      ),
    ).toEqual(['Magyar']);
  });
});
