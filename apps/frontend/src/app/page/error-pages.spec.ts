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
import { errorKind } from '../error-page';
import { LanguageService } from '../language.service';

@Component({ template: '' })
class Placeholder {}

afterEach(() => vi.restoreAllMocks());

describe('errorKind', () => {
  it.each([
    ['500', 'unexpected'],
    ['unexpected', 'unexpected'],
    ['503', 'unavailable'],
    ['offline', 'offline'],
    ['anything', 'not-found'],
    [null, 'not-found'],
  ] as const)('maps %s to %s', (value, kind) => {
    expect(errorKind(value)).toBe(kind);
  });
});

describe('error pages', () => {
  it('offers only navigation home for a missing page and sets a localized title', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    TestBed.inject(LanguageService).setLanguage('hu');
    const harness = await RouterTestingHarness.create('/missing/page');
    const element = harness.routeNativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toBe('Az oldal nem található');
    expect(element.querySelector('button')).toBeNull();
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/');
    expect(element.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(TestBed.inject(Title).getTitle()).toBe('Az oldal nem található | Weather App');
  });

  it.each([
    ['/error/503', 'Service unavailable'],
    ['/error/offline', 'You are offline'],
    ['/error/500', 'Something went wrong'],
  ])('offers a reload for the recoverable %s page', async (url, heading) => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    TestBed.inject(LanguageService).setLanguage('en');
    const harness = await RouterTestingHarness.create(url);
    const element = harness.routeNativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toBe(heading);
    expect(element.querySelector('button.primary')?.textContent?.trim()).toBe('Reload page');
  });

  it('shows the offline page, keeping the address, when a route fails to load offline', async () => {
    const offline = { online: () => false, reconnects: EMPTY };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: Connectivity, useValue: offline },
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
    const harness = await RouterTestingHarness.create('/start');
    await harness.navigateByUrl('/news');

    expect((harness.routeNativeElement as HTMLElement).querySelector('h1')?.textContent).toBe(
      'You are offline',
    );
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
