import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { App } from './app';
import { routes } from './app.routes';
import { ThemeService } from './theme.service';

describe('application shell', () => {
  afterEach(() => {
    localStorage.removeItem('weather-app.theme');
    localStorage.removeItem('weather-app.language');
    delete document.documentElement.dataset['theme'];
  });

  it('renders the dashboard and accessible controls', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toContain('Weather dashboard');
    expect(element.querySelector('input[type="search"]')?.hasAttribute('disabled')).toBe(true);
    expect(element.querySelectorAll('select').length).toBe(4);
  });

  it('persists an explicit theme and returns to system preference', () => {
    TestBed.configureTestingModule({});
    const theme = TestBed.inject(ThemeService);
    theme.setPreference('dark');

    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem('weather-app.theme')).toBe('dark');

    theme.setPreference('system');

    expect(document.documentElement.dataset['theme']).toBeUndefined();
    expect(localStorage.getItem('weather-app.theme')).toBeNull();
  });

  it('ignores an invalid stored theme', () => {
    localStorage.setItem('weather-app.theme', 'invalid');
    TestBed.configureTestingModule({});

    expect(TestBed.inject(ThemeService).preference()).toBe('system');
  });
});
