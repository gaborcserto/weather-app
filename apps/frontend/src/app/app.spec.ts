import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { App } from './app';
import { routes } from './app.routes';
import { ThemeService } from './theme.service';

describe('application shell', () => {
  afterEach(() => {
    delete document.documentElement.dataset['theme'];
  });

  it('renders the dashboard and accessible controls', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toContain('Choose a location');
    expect(element.querySelector('input[role="combobox"]')?.hasAttribute('disabled')).toBe(false);
    expect(element.querySelectorAll('header select').length).toBe(0);
    expect(element.querySelectorAll('app-forecast input[type=radio]').length).toBe(4);
    expect(element.querySelectorAll('app-forecast input[type=radio]:checked').length).toBe(2);
    expect(element.querySelector('footer')).not.toBeNull();
  });

  it('lifts the header only while the top sentinel is scrolled out of view', async () => {
    let report: (visible: boolean) => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          report = (visible) => callback([{ isIntersecting: visible }]);
        }
        observe(): void {}
        disconnect = disconnect;
      },
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    const header = (fixture.nativeElement as HTMLElement).querySelector('.site-header');

    expect(header?.classList.contains('scrolled')).toBe(false);

    report(false);
    await fixture.whenStable();
    expect(header?.classList.contains('scrolled')).toBe(true);

    report(true);
    await fixture.whenStable();
    expect(header?.classList.contains('scrolled')).toBe(false);

    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });

  it('marks the current navigation route when a query string is present', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/?sample=1');
    await fixture.whenStable();
    const current = (fixture.nativeElement as HTMLElement).querySelector(
      'app-navigation-menu [aria-current="page"]',
    );
    expect(current?.textContent).toContain('Weather dashboard');
  });

  it('applies an explicit theme and returns to system preference', () => {
    TestBed.configureTestingModule({});
    const theme = TestBed.inject(ThemeService);
    theme.setPreference('dark');

    expect(document.documentElement.dataset['theme']).toBe('dark');

    theme.setPreference('system');

    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });
});
