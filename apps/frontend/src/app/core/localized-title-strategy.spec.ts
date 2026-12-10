import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Routes, TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { routes as appRoutes } from '../app.routes';
import { LanguageService } from '../language.service';
import { LocalizedTitleStrategy } from './localized-title-strategy';

@Component({ template: '' })
class Placeholder {}

const routes: Routes = [
  { path: '', title: 'appTitle', component: Placeholder },
  { path: 'favorites', title: 'favorites', component: Placeholder },
  { path: 'untitled', component: Placeholder },
  { path: 'broken', title: 'Not a message key', component: Placeholder },
];

function setUp(language: 'en' | 'hu'): Title {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: TitleStrategy, useClass: LocalizedTitleStrategy },
    ],
  });
  TestBed.inject(LanguageService).setLanguage(language);

  return TestBed.inject(Title);
}

afterEach(() => localStorage.removeItem('weather-app.language'));

describe('localized title strategy', () => {
  it('shows the application title alone and names other pages before it', async () => {
    const title = setUp('hu');
    const harness = await RouterTestingHarness.create('/');

    expect(title.getTitle()).toBe('Weather App');

    await harness.navigateByUrl('/favorites');

    expect(title.getTitle()).toBe('Kedvenc helyek | Weather App');
  });

  it('follows a language change on the current page', async () => {
    const title = setUp('hu');
    const harness = await RouterTestingHarness.create('/favorites');

    TestBed.inject(LanguageService).setLanguage('en');
    await harness.fixture.whenStable();

    expect(title.getTitle()).toBe('Favorite locations | Weather App');
  });

  it('leaves the title of an untitled route to the page', async () => {
    const title = setUp('en');
    const harness = await RouterTestingHarness.create('/favorites');

    title.setTitle('Set by the page');
    await harness.navigateByUrl('/untitled');
    TestBed.inject(LanguageService).setLanguage('hu');
    await harness.fixture.whenStable();

    expect(title.getTitle()).toBe('Set by the page');
  });

  it('rejects a route title that is not a message key', async () => {
    setUp('en');
    const harness = await RouterTestingHarness.create();

    await expect(harness.navigateByUrl('/broken')).rejects.toThrow(
      'Route title "Not a message key" is not a message key',
    );
  });

  it('accepts every application route title', () => {
    const titles = appRoutes.flatMap((route) => [route, ...(route.children ?? [])]);

    for (const route of titles.filter((candidate) => typeof candidate.title === 'string')) {
      expect(Object.keys(TestBed.inject(LanguageService).text())).toContain(route.title);
    }
  });
});
