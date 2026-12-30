import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { en } from '../i18n/messages.en';
import { hu } from '../i18n/messages.hu';
import { Language, LanguageService } from '../language.service';
import { GeolocationFailure } from './current-location';
import { GEOLOCATION_FAILURES, GeolocationErrorDialog } from './geolocation-error-dialog';

/** jsdom has no modal dialogs; a stand-in toggles `open` and fires `close` like a browser. */
function stubModalDialogs(): void {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      },
    },
  });
}

async function render(
  failure: GeolocationFailure | null,
  language: Language = 'en',
): Promise<ComponentFixture<GeolocationErrorDialog>> {
  TestBed.inject(LanguageService).setLanguage(language);
  const fixture = TestBed.createComponent(GeolocationErrorDialog);
  fixture.componentRef.setInput('failure', failure);
  await fixture.whenStable();

  return fixture;
}

function dialog(fixture: ComponentFixture<GeolocationErrorDialog>): HTMLDialogElement {
  const element = (fixture.nativeElement as HTMLElement).querySelector('dialog');

  if (!element) {
    throw new Error('Missing dialog');
  }

  return element;
}

function actions(fixture: ComponentFixture<GeolocationErrorDialog>): string[] {
  return [...dialog(fixture).querySelectorAll('.actions button')].map(
    (button) => button.textContent?.trim() ?? '',
  );
}

const retryable: GeolocationFailure[] = [
  'dismissed',
  'unavailable',
  'timeout',
  'failed',
  'offline',
];
const final: GeolocationFailure[] = ['unsupported', 'insecure', 'not-found'];

describe('GeolocationErrorDialog', () => {
  beforeAll(stubModalDialogs);

  afterAll(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stays closed without a failure', async () => {
    const fixture = await render(null);

    expect(dialog(fixture).open).toBe(false);
  });

  it('shows the suggested timeout content as an alert dialog with Cancel and Try again', async () => {
    const fixture = await render('timeout');
    const element = dialog(fixture);

    expect(element.open).toBe(true);
    expect(element.getAttribute('role')).toBe('alertdialog');
    expect(element.querySelector('h2')?.textContent).toBe('Location unavailable');
    expect(element.querySelector('p')?.textContent).toContain(
      "We couldn't determine your current location",
    );
    expect(element.querySelector('ng-icon[name="lucideMapPinOff"]')).not.toBeNull();
    expect(actions(fixture)).toEqual(['Cancel', 'Try again']);
  });

  it.each(retryable)('offers a retry for %s', async (failure) => {
    const fixture = await render(failure);

    expect(actions(fixture)).toEqual(['Cancel', 'Try again']);
    expect(dialog(fixture).querySelector('h2')?.textContent).toBe(
      en[GEOLOCATION_FAILURES[failure].title],
    );
  });

  it.each(final)('offers only Close for %s, where retrying cannot help', async (failure) => {
    const fixture = await render(failure);

    expect(actions(fixture)).toEqual(['Close']);
    expect(dialog(fixture).querySelector('p')?.textContent).toBe(
      en[GEOLOCATION_FAILURES[failure].description],
    );
  });

  it('explains a blocked permission with browser settings instructions', async () => {
    const fixture = await render('denied');

    expect(dialog(fixture).textContent).toContain("browser's site settings");
  });

  it('offers a retry for a blocked permission, because the user may allow it and try again', async () => {
    const fixture = await render('denied');

    expect(actions(fixture)).toEqual(['Cancel', 'Try again']);
  });

  it('is localized in Hungarian', async () => {
    const fixture = await render('timeout', 'hu');
    const element = dialog(fixture);

    expect(element.querySelector('h2')?.textContent).toBe(hu.geolocationUnavailableTitle);
    expect(element.querySelector('p')?.textContent).toBe(hu.geolocationTimeout);
    expect(actions(fixture)).toEqual([hu.cancel, hu.retry]);
    expect(element.querySelector('.close')?.getAttribute('aria-label')).toBe(hu.close);
  });

  it('reports retry and dismissal to its owner', async () => {
    const fixture = await render('unavailable');
    const retry = vi.fn<() => void>();
    const dismiss = vi.fn<() => void>();
    fixture.componentInstance.retry.subscribe(retry);
    fixture.componentInstance.dismiss.subscribe(dismiss);
    const [cancel, tryAgain] =
      dialog(fixture).querySelectorAll<HTMLButtonElement>('.actions button');

    tryAgain?.click();
    cancel?.click();
    dialog(fixture).querySelector<HTMLButtonElement>('.close')?.click();
    dialog(fixture).dispatchEvent(new Event('cancel', { cancelable: true }));

    expect(retry).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(3);
  });

  it('keeps the last content while closing', async () => {
    const fixture = await render('offline');

    fixture.componentRef.setInput('failure', null);
    await fixture.whenStable();

    expect(dialog(fixture).open).toBe(false);
    expect(dialog(fixture).querySelector('h2')?.textContent).toBe(en.geolocationOfflineTitle);
  });
});
