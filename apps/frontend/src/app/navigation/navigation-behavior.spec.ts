import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NewsApi } from '../news/news-api';
import { NewsSources } from '../news/news-sources';
import { TemperatureUnitPreference } from '../weather/temperature';
import { NavigationDrawer } from './navigation-drawer';

const sources = [
  { id: 'telex', name: 'Telex', language: 'hu', category: null, region: 'domestic' as const },
  { id: 'cnn', name: 'CNN', language: 'en', category: null, region: 'global' as const },
];

/** Componentless routes that mirror the application's navigation destinations. */
const pageRoutes: Routes = [
  { path: '', pathMatch: 'full', children: [] },
  { path: 'favorites', children: [] },
  { path: 'news', children: [] },
  { path: 'news/:sourceId', children: [] },
];

/** Labels of the navigation items currently marked as the page, in menu order. */
function currentItems(element: HTMLElement): string[] {
  return [...element.querySelectorAll<HTMLButtonElement>('app-navigation-menu button')]
    .filter((entry) => entry.getAttribute('aria-current') === 'page')
    .map((entry) => entry.textContent?.trim() ?? '');
}

/** A drawer whose native dialog methods are replaced, as jsdom-style environments lack them. */
function setup(matchesMedia = true, routes: Routes = []) {
  vi.stubGlobal('matchMedia', () => ({ matches: matchesMedia }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: NewsApi, useValue: { sources: () => of({ sources }) } },
    ],
  });
  const fixture = TestBed.createComponent(NavigationDrawer);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const dialog = element.querySelector('dialog') as HTMLDialogElement;

  dialog.showModal = () => dialog.setAttribute('open', '');
  dialog.close = () => {
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
  };

  return { fixture, element, drawer: fixture.componentInstance };
}

describe('navigation behavior', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.style.overflow = '';
  });

  it('shows one level of direct entries without previews or submenu arrows', () => {
    const { fixture, element, drawer } = setup();

    drawer.open(document.createElement('button'));
    fixture.detectChanges();

    const entries = element.querySelectorAll<HTMLButtonElement>('app-navigation-menu button');

    expect([...entries].map((entry) => entry.textContent?.trim())).toEqual([
      'Weather dashboard',
      'Favorite locations',
      'News',
    ]);
    expect([...entries].some((entry) => entry.hasAttribute('aria-pressed'))).toBe(false);
    expect(element.querySelector('app-navigation-preview, .context-column, .arrow')).toBeNull();
  });

  it('navigates directly from every viewport size and closes after navigation', async () => {
    const { fixture, element, drawer } = setup(true);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    drawer.open(document.createElement('button'));
    fixture.detectChanges();
    element.querySelectorAll<HTMLButtonElement>('app-navigation-menu button')[1]?.click();
    await Promise.resolve();

    expect(navigate).toHaveBeenCalledWith('/favorites');
    expect(drawer.expanded()).toBe(false);

    fixture.destroy();
  });

  it('keeps the drawer open while news sources and the temperature unit change', () => {
    const { fixture, element, drawer } = setup();
    const news = TestBed.inject(NewsSources);
    const units = TestBed.inject(TemperatureUnitPreference);

    drawer.open(document.createElement('button'));
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('app-news-source-tags button')?.click();
    element.querySelectorAll<HTMLInputElement>('app-segmented-control input')[1]?.click();
    fixture.detectChanges();

    expect(news.enabledIds()).toEqual(['telex']);
    expect(units.unit()).toBe('f');
    expect(drawer.expanded()).toBe(true);
  });

  it.each([
    ['/', 'Weather dashboard'],
    ['/?sample=1', 'Weather dashboard'],
    ['/favorites', 'Favorite locations'],
    ['/news', 'News'],
    ['/news/telex', 'News'],
  ])('marks only the navigation item for %s as the current page', async (url, label) => {
    const { fixture, element } = setup(true, pageRoutes);

    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();

    expect(currentItems(element)).toEqual([label]);
  });

  it('follows the current page through a sequence of navigations', async () => {
    const { fixture, element } = setup(true, pageRoutes);
    const router = TestBed.inject(Router);

    for (const [url, label] of [
      ['/news', 'News'],
      ['/favorites', 'Favorite locations'],
      ['/news/telex', 'News'],
      ['/', 'Weather dashboard'],
    ] as const) {
      await router.navigateByUrl(url);
      fixture.detectChanges();

      expect(currentItems(element)).toEqual([label]);
    }
  });

  it('loads the news source catalog only once the drawer has been opened', () => {
    const { fixture, element, drawer } = setup();

    expect(element.querySelector('app-news-source-tags')).toBeNull();
    expect(TestBed.inject(NewsSources).catalog()).toEqual([]);

    drawer.open(document.createElement('button'));
    fixture.detectChanges();

    expect(element.querySelector('app-news-source-tags')).not.toBeNull();
    expect(TestBed.inject(NewsSources).catalog()).toEqual(sources);
  });
});
