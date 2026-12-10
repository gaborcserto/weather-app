import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, withNavigationErrorHandler } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { EMPTY } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../app.routes';
import { Connectivity } from '../core/connectivity';
import { navigationErrorRedirect } from '../core/navigation-errors';
import { Language, LanguageService } from '../language.service';
import { PREFERENCES_KEY } from '../preferences/preferences';
import { PAGE_RELOAD, reloadRequestedAddress } from './error-page';

@Component({ template: '' })
class Placeholder {}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

async function render(url: string, language: Language = 'en'): Promise<HTMLElement> {
  TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
  TestBed.inject(LanguageService).setLanguage(language);
  const harness = await RouterTestingHarness.create(url);

  return harness.routeNativeElement as HTMLElement;
}

function visibleText(element: Element | null): string {
  const copy = element?.cloneNode(true) as HTMLElement | undefined;
  copy?.querySelectorAll('.visually-hidden').forEach((hidden) => hidden.remove());

  return copy?.textContent?.trim() ?? '';
}

function actionLabels(element: HTMLElement): string[] {
  return [...element.querySelectorAll('.actions a, .actions button')].map(
    (action) => action.textContent?.trim() ?? '',
  );
}

describe('not-found page', () => {
  it('renders 4-cloud-4 for unknown addresses and states the full code in the heading', async () => {
    const element = await render('/missing/page', 'hu');
    const code = element.querySelector('.code');
    const heading = element.querySelector('h1');

    expect(code?.getAttribute('aria-hidden')).toBe('true');
    expect(code?.textContent?.replace(/\s/g, '')).toBe('44');
    expect(code?.querySelectorAll('img')).toHaveLength(1);
    expect(code?.querySelector('img')?.getAttribute('src')).toBe('weather-icons/cloudy.svg');
    expect(code?.querySelector('[data-face]')?.getAttribute('data-face')).toBe('concerned');
    expect(heading?.textContent?.trim()).toBe('Hibakód: 404 – Ez az oldal elsodródott');
    expect(visibleText(heading)).toBe('Ez az oldal elsodródott');
    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(element.querySelector('main')).not.toBeNull();
  });

  it('offers only a primary link to the dashboard and sets a localized title', async () => {
    const element = await render('/missing/page', 'hu');
    const home = element.querySelector('.actions a');

    expect(element.querySelector('button')).toBeNull();
    expect(home?.getAttribute('href')).toBe('/');
    expect(home?.classList).toContain('primary');
    expect(TestBed.inject(Title).getTitle()).toBe('Az oldal nem található | Weather App');
  });

  it('moves focus to the heading', async () => {
    const element = await render('/missing');

    expect(document.activeElement).toBe(element.querySelector('h1'));
  });
});

describe('error page states', () => {
  it.each([
    {
      url: '/error/500',
      digits: '50',
      icon: 'weather-icons/thunderstorms.svg',
      face: null,
      heading: 'Error code 500 – Something went wrong',
      title: 'Server error | Weather App',
      actions: ['Try again', 'Back to dashboard'],
    },
    {
      url: '/error/503',
      digits: '53',
      icon: 'weather-icons/cloudy.svg',
      face: 'sleeping',
      heading: 'Error code 503 – Weather is taking a short break',
      title: 'Service unavailable | Weather App',
      actions: ['Try again', 'Back to dashboard'],
    },
    {
      url: '/error/unexpected',
      digits: '',
      icon: 'weather-icons/cloudy.svg',
      face: 'confused',
      heading: 'Unexpected turbulence',
      title: 'Application error | Weather App',
      actions: ['Try again', 'Back to dashboard'],
    },
  ])('renders $url with its Meteocons artwork and actions', async (state) => {
    const element = await render(state.url);
    const code = element.querySelector('.code');

    expect(code?.textContent?.replace(/\s/g, '')).toBe(state.digits);
    expect(code?.querySelector('img')?.getAttribute('src')).toBe(state.icon);
    expect(code?.querySelector('[data-face]')?.getAttribute('data-face') ?? null).toBe(state.face);
    expect(element.querySelector('h1')?.textContent?.trim()).toBe(state.heading);
    expect(TestBed.inject(Title).getTitle()).toBe(state.title);
    expect(actionLabels(element)).toEqual(state.actions);
  });

  it('shows a disconnected-network symbol without a code or weather icon when offline', async () => {
    const element = await render('/error/offline');

    expect(element.querySelector('.code img')).toBeNull();
    expect(element.querySelector('.code ng-icon.symbol svg')).not.toBeNull();
    expect(element.querySelector('h1')?.textContent?.trim()).toBe("You're offline");
    expect(actionLabels(element)).toEqual(['Try again']);
  });

  it('follows a language change in the content and document title', async () => {
    const element = await render('/error/503');
    TestBed.inject(LanguageService).setLanguage('hu');
    TestBed.tick();

    expect(visibleText(element.querySelector('h1'))).toBe('Az időjárás most egy kis szünetet tart');
    expect(element.querySelector('button')?.textContent?.trim()).toBe('Újrapróbálás');
    expect(TestBed.inject(Title).getTitle()).toBe('A szolgáltatás nem érhető el | Weather App');
  });
});

describe('error page recovery', () => {
  it('clears the redirect state before reloading, so the requested address loads again', () => {
    const calls: string[] = [];
    const view = {
      location: { href: 'https://app.test/news', reload: () => calls.push('reload') },
      history: {
        replaceState: (state: unknown, _title: string, url?: string | URL | null) =>
          calls.push(`replace ${JSON.stringify(state)} ${String(url)}`),
      },
    };

    reloadRequestedAddress(view);

    expect(calls).toEqual(['replace null https://app.test/news', 'reload']);
  });

  it('reloads once however often Try again is activated, keeping stored preferences', async () => {
    const reload = vi.fn<() => void>();
    localStorage.setItem(PREFERENCES_KEY, '{"language":"hu"}');
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: PAGE_RELOAD, useValue: reload }],
    });
    const harness = await RouterTestingHarness.create('/error/unexpected');
    const button = (harness.routeNativeElement as HTMLElement).querySelector('button');

    button?.click();
    button?.click();
    harness.detectChanges();

    expect(reload).toHaveBeenCalledOnce();
    expect(button?.disabled).toBe(true);
    expect(localStorage.getItem(PREFERENCES_KEY)).toBe('{"language":"hu"}');
  });

  it('returns to the dashboard route from Back to dashboard', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Placeholder, pathMatch: 'full' },
          ...routes.slice(1),
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create('/error/500');
    const home = (harness.routeNativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      '.actions a',
    );

    home?.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Location).path()).toBe('');
  });
});

describe('navigation failures', () => {
  it.each([
    [false, "You're offline"],
    [true, 'Unexpected turbulence'],
  ])('with online=%s show "%s", keeping the requested address', async (online, heading) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: Connectivity, useValue: { online: () => online, reconnects: EMPTY } },
        provideRouter(
          [
            { path: 'news', loadComponent: () => Promise.reject(new Error('chunk failed')) },
            { path: 'start', component: Placeholder },
            ...routes.slice(1),
          ],
          withNavigationErrorHandler(navigationErrorRedirect),
        ),
      ],
    });
    TestBed.inject(LanguageService).setLanguage('en');
    const harness = await RouterTestingHarness.create('/start');
    await harness.navigateByUrl('/news');

    expect(
      (harness.routeNativeElement as HTMLElement).querySelector('h1')?.textContent?.trim(),
    ).toBe(heading);
    expect(TestBed.inject(Location).path()).toBe('/news');
  });
});

describe('Connectivity', () => {
  it('follows browser online and offline events', () => {
    const connectivity = TestBed.inject(Connectivity);
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));

    expect(connectivity.online()).toBe(false);

    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));

    expect(connectivity.online()).toBe(true);
  });
});
