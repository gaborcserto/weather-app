import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from './app';
import { routes } from './app.routes';
import { LanguageService } from './language.service';
import { PanelStatus } from './shared/panel-status/panel-status';

describe('localized presentation', () => {
  afterEach(() => {
    localStorage.removeItem('weather-app.language');
    document.documentElement.lang = 'en';
  });

  it('updates page language and displayed dashboard text', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/');
    TestBed.inject(LanguageService).setLanguage('hu');
    await fixture.whenStable();

    expect(document.documentElement.lang).toBe('hu');
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain(
      'Kezdéshez válasszon egy helyet',
    );
  });

  it('renders unknown paths without the application header or footer', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/unknown');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      'Error code 404 – This page has drifted away',
    );
    expect(element.querySelector('header')).toBeNull();
    expect(element.querySelector('footer')).toBeNull();
  });

  it('announces an error without replacing its surrounding module', async () => {
    const fixture = TestBed.createComponent(PanelStatus);
    fixture.componentRef.setInput('state', 'error');
    fixture.componentRef.setInput('message', 'Could not refresh');
    await fixture.whenStable();
    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');

    expect(alert?.textContent).toContain('Could not refresh');
  });
});

describe('error page localization', () => {
  afterEach(() => {
    localStorage.removeItem('weather-app.language');
    document.documentElement.lang = 'en';
  });

  it.each([
    ['500', 'Error code 500 – Something went wrong', 'Hibakód: 500 – Valami hiba történt'],
    [
      '503',
      'Error code 503 – Weather is taking a short break',
      'Hibakód: 503 – Az időjárás most egy kis szünetet tart',
    ],
    ['offline', "You're offline", 'Nincs internetkapcsolat'],
  ])('localizes the %s error page in both languages', async (kind, english, hungarian) => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    const locale = TestBed.inject(LanguageService);
    locale.setLanguage('en');
    await TestBed.inject(Router).navigateByUrl('/error/' + kind);
    await fixture.whenStable();
    const heading = (fixture.nativeElement as HTMLElement).querySelector('h1');

    expect(heading?.textContent?.trim()).toBe(english);

    locale.setLanguage('hu');
    await fixture.whenStable();

    expect(heading?.textContent?.trim()).toBe(hungarian);
  });
});

describe('language catalog', () => {
  afterEach(() => {
    localStorage.removeItem('weather-app.language');
    document.documentElement.lang = 'en';
  });

  it('provides a nonempty Hungarian message for each English message', () => {
    TestBed.configureTestingModule({});
    const locale = TestBed.inject(LanguageService);
    locale.setLanguage('en');
    const english = locale.text();
    locale.setLanguage('hu');
    const hungarian = locale.text();

    expect(Object.keys(hungarian).sort()).toEqual(Object.keys(english).sort());
    expect(Object.values(hungarian).every((message) => message.trim().length > 0)).toBe(true);
    expect(Object.values(english).every((message) => message.trim().length > 0)).toBe(true);
  });
});

describe('module status and recovery presentation', () => {
  it.each(['loading', 'refreshing', 'empty', 'unavailable', 'stale', 'offline'] as const)(
    'presents the %s state as a polite status',
    async (state) => {
      const fixture = TestBed.createComponent(PanelStatus);
      fixture.componentRef.setInput('state', state);
      fixture.componentRef.setInput('message', 'Example status');
      await fixture.whenStable();
      const status = (fixture.nativeElement as HTMLElement).querySelector('[role="status"]');

      expect(status?.textContent).toContain('Example status');
    },
  );

  it('returns from an error page to the dashboard using its home link', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/error/503');
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a');

    expect(link?.getAttribute('href')).toBe('/');

    link?.click();
    await fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/');
    expect((fixture.nativeElement as HTMLElement).querySelector('app-home')).not.toBeNull();
  });
});
