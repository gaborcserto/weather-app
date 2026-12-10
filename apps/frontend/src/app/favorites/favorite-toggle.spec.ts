import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LanguageService } from '../language.service';
import { locationId, SavedLocation } from '../location/location';
import { FavoriteToggle } from './favorite-toggle';
import { FAVORITES_LIMIT, FavoritesStore } from './favorites-store';

function place(name: string, latitude: number): SavedLocation {
  return {
    id: locationId('US', latitude, -89),
    name,
    country: 'United States',
    countryCode: 'US',
    latitude,
    longitude: -89,
    timezone: null,
    administrativeAreas: [],
  };
}

async function render(location: SavedLocation) {
  TestBed.inject(LanguageService).setLanguage('en');
  const fixture = TestBed.createComponent(FavoriteToggle);
  fixture.componentRef.setInput('location', location);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const button = element.querySelector('button');

  if (!button) {
    throw new Error('Missing toggle');
  }

  return { fixture, element, button };
}

describe('FavoriteToggle', () => {
  it('adds and removes the location by identity and announces each change', async () => {
    const springfield = place('Springfield', 39.8);
    const { fixture, element, button } = await render(springfield);
    const store = TestBed.inject(FavoritesStore);

    expect(button.getAttribute('aria-label')).toBe('Add Springfield to favorites');
    expect(button.classList).not.toContain('icon-filled');

    button.click();
    await fixture.whenStable();

    expect(store.find(springfield)?.location).toEqual(springfield);
    expect(button.getAttribute('aria-label')).toBe('Remove Springfield from favorites');
    expect(button.classList).toContain('icon-filled');
    expect(element.querySelector('[role=status]')?.textContent).toBe(
      'Springfield was added to favorites.',
    );

    button.click();
    await fixture.whenStable();

    expect(store.entries()).toEqual([]);
    expect(element.querySelector('[role=status]')?.textContent).toBe(
      'Springfield was removed from favorites.',
    );
  });

  it('treats an identically named place elsewhere as a different favorite', async () => {
    const store = TestBed.inject(FavoritesStore);
    store.add(place('Springfield', 39.8));
    const { button } = await render(place('Springfield', 42.1));

    expect(button.getAttribute('aria-label')).toBe('Add Springfield to favorites');

    button.click();

    expect(store.entries()).toHaveLength(2);
  });

  it('reflects changes made elsewhere, such as removal on the favorites page', async () => {
    const springfield = place('Springfield', 39.8);
    const store = TestBed.inject(FavoritesStore);
    store.add(springfield);
    const { fixture, button } = await render(springfield);

    store.remove(springfield.id);
    await fixture.whenStable();

    expect(button.getAttribute('aria-label')).toBe('Add Springfield to favorites');
  });

  it('shows a saved search result as this position-named place and removes that favorite', async () => {
    const store = TestBed.inject(FavoritesStore);
    const searched = place('Springfield', 39.8);
    const located: SavedLocation = {
      ...place('Springfield', 39.77),
      extent: { south: 39.7, west: -89.8, north: 39.9, east: -88.5 },
      origin: 'position',
    };
    store.add(searched);
    const { fixture, button } = await render(located);

    expect(button.getAttribute('aria-label')).toBe('Remove Springfield from favorites');
    expect(button.classList).toContain('icon-filled');

    button.click();
    await fixture.whenStable();

    expect(store.entries()).toEqual([]);
  });

  it('animates the heart only after a press, and differently for adding and removing', async () => {
    const { fixture, element, button } = await render(place('Springfield', 39.8));
    const heart = () => element.querySelector('ng-icon');

    expect(heart()?.classList.contains('added')).toBe(false);
    expect(heart()?.classList.contains('removed')).toBe(false);

    button.click();
    await fixture.whenStable();

    expect(heart()?.classList.contains('added')).toBe(true);

    heart()?.dispatchEvent(new Event('animationend'));
    await fixture.whenStable();

    expect(heart()?.classList.contains('added')).toBe(false);

    button.click();
    await fixture.whenStable();

    expect(heart()?.classList.contains('removed')).toBe(true);
  });

  it('does not animate a heart that is already filled when it first renders', async () => {
    const springfield = place('Springfield', 39.8);
    TestBed.inject(FavoritesStore).add(springfield);
    const { element, button } = await render(springfield);

    expect(button.classList).toContain('icon-filled');
    expect(element.querySelector('ng-icon')?.classList.contains('added')).toBe(false);
  });

  it('explains a full list instead of adding', async () => {
    const store = TestBed.inject(FavoritesStore);

    for (let index = 0; index < FAVORITES_LIMIT; index++) {
      store.add(place(`Example ${index}`, index));
    }

    const { fixture, element, button } = await render(place('Springfield', 39.8));
    button.click();
    await fixture.whenStable();

    expect(store.entries()).toHaveLength(FAVORITES_LIMIT);
    expect(element.querySelector('[role=status]')?.textContent).toBe(
      'Favorites are full (20). Remove one to add Springfield.',
    );
  });
});
