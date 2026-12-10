import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FavoritesStore } from '../favorites/favorites-store';
import { NewsSources } from '../news/news-sources';
import { NavigationDrawer } from './navigation-drawer';
import { NavigationMenu } from './navigation-menu';

const source = {
  id: 'example',
  name: 'Example source',
  language: 'hu',
  category: null,
  region: 'domestic' as const,
};

describe('navigation behavior', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.style.overflow = '';
  });

  it('shows only main entries and selects desktop previews without navigating', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
    TestBed.inject(NewsSources).setCatalog([source]);
    const fixture = TestBed.createComponent(NavigationDrawer);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl');
    const item = {
      id: 'favorites' as const,
      label: 'Favorites',
      path: '/favorites',
      icon: 'lucideHeart',
      preview: true,
    };
    fixture.componentInstance.activate(item);
    fixture.detectChanges();
    expect(fixture.componentInstance.preview()).toEqual(item);
    const navigation = fixture.nativeElement.querySelector('app-navigation-menu') as HTMLElement;
    expect(navigation.querySelectorAll('button').length).toBe(3);
    expect(navigation.textContent).not.toContain('Example source');
    expect(navigation.textContent).not.toContain('Settings');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('manages favorites visibility and news sources in the desktop panel using shared state', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const favorites = TestBed.inject(FavoritesStore);
    favorites.add({
      id: 'XX:1.0000:2.0000',
      name: 'Example city',
      country: 'Example country',
      countryCode: 'XX',
      latitude: 1,
      longitude: 2,
      timezone: null,
      administrativeAreas: [],
    });
    const sources = TestBed.inject(NewsSources);
    sources.setCatalog([source]);
    const fixture = TestBed.createComponent(NavigationDrawer);
    fixture.detectChanges();
    const [, favoritesItem, newsItem] = fixture.debugElement
      .query(By.directive(NavigationMenu))
      .injector.get(NavigationMenu)
      .items();

    if (!favoritesItem || !newsItem) {
      throw new Error('Missing navigation items');
    }

    fixture.componentInstance.activate(favoritesItem);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const visibility = element.querySelector<HTMLInputElement>('app-favorites-manager input');
    visibility?.click();

    expect(favorites.entries()[0]?.visible).toBe(false);
    expect(element.querySelector('app-favorites-manager .remove')).toBeNull();

    fixture.componentInstance.activate(newsItem);
    fixture.detectChanges();
    element.querySelector<HTMLInputElement>('app-news-source-manager input')?.click();

    expect(sources.enabledIds()).toEqual(['example']);
  });

  it('navigates directly on smaller screens and dismisses after success', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(NavigationDrawer);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    dialog.showModal = () => dialog.setAttribute('open', '');
    dialog.close = () => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    };

    fixture.componentInstance.open(document.createElement('button'));
    fixture.componentInstance.activate({
      id: 'favorites',
      label: 'Favorites',
      path: '/favorites',
      preview: true,
      icon: 'lucideHeart',
    });
    await Promise.resolve();

    expect(navigate).toHaveBeenCalledWith('/favorites');
    expect(fixture.componentInstance.expanded()).toBe(false);

    fixture.destroy();
  });
});
