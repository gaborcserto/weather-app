import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WEATHER_UNIT_PROFILES, type WeatherBatchItem } from '@weather-news/contracts';

import { LanguageService } from '../language.service';
import { SavedLocation } from '../location/location';
import { SelectedLocation } from '../location/selected-location';
import { TemperatureUnitPreference } from '../weather/temperature';
import { WeatherApi } from '../weather/weather-api';
import { FavoriteWeather } from './favorite-weather';
import { Favorites } from './favorites';
import { FavoritesManager } from './favorites-manager';
import { FavoritesStore } from './favorites-store';

const budapest: SavedLocation = {
  id: 'HU:47.4979:19.0402',
  name: 'Example Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 47.4979,
  longitude: 19.0402,
  timezone: 'Europe/Budapest',
  administrativeAreas: ['Example Budapest'],
};
const szeged: SavedLocation = { ...budapest, id: 'HU:46.2530:20.1414', name: 'Example Szeged' };
const berlin: SavedLocation = {
  ...budapest,
  id: 'DE:52.5244:13.4105',
  name: 'Berlin',
  country: 'Németország',
  countryCode: 'DE',
  administrativeAreas: ['Land Berlin'],
  translations: {
    hu: { name: 'Berlin', country: 'Németország', administrativeAreas: ['Land Berlin'] },
    en: { name: 'Berlin', country: 'Germany', administrativeAreas: ['Land Berlin'] },
  },
};

function snow(temperature: number): WeatherBatchItem {
  return {
    status: 'available',
    data: {
      unitSystem: 'metric',
      units: WEATHER_UNIT_PROFILES.metric,
      location: { ...budapest, timezone: 'Europe/Budapest' },
      temperature,
      weather: { condition: 'snow', isDay: true, intensity: 'light' },
      observedAt: '2026-12-08T10:00:00Z',
      freshness: {
        retrievedAt: '2026-12-08T10:00:00Z',
        staleAt: '2026-12-08T10:15:00Z',
        isStale: false,
      },
    },
  };
}

function clear(temperature: number): WeatherBatchItem {
  return {
    status: 'available',
    data: {
      unitSystem: 'metric',
      units: WEATHER_UNIT_PROFILES.metric,
      location: { ...budapest, timezone: 'Europe/Budapest' },
      temperature,
      weather: { condition: 'clear', isDay: true, intensity: null },
      observedAt: '2026-12-08T10:00:00Z',
      freshness: {
        retrievedAt: '2026-12-08T10:00:00Z',
        staleAt: '2026-12-08T10:15:00Z',
        isStale: false,
      },
    },
  };
}

async function renderFavoriteIcons(
  results: WeatherBatchItem[],
  language: 'en' | 'hu',
): Promise<HTMLElement> {
  TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch: () => of(results) } });
  TestBed.inject(LanguageService).setLanguage(language);
  const store = TestBed.inject(FavoritesStore);
  store.add(budapest);
  store.add(szeged);
  const fixture = TestBed.createComponent(Favorites);
  await fixture.whenStable();

  return fixture.nativeElement as HTMLElement;
}

describe('dashboard favorite cards', () => {
  // The condition is text inside its own card, so the icon beside it is decorative and neighbouring
  // cards with the same condition each announce their own location's condition.
  it.each([
    ['en', ['Clear', 'Clear']],
    ['hu', ['Derült', 'Derült']],
  ] as const)(
    'announces identical neighbouring conditions as text in each card (%s)',
    async (language, conditions) => {
      const element = await renderFavoriteIcons([clear(20), clear(18)], language);
      const cards = element.querySelectorAll('li');

      expect([...cards].map((card) => card.querySelector('.visually-hidden')?.textContent)).toEqual(
        conditions,
      );
      expect(
        [...element.querySelectorAll('li img')].map((icon) => icon.getAttribute('alt')),
      ).toEqual(['', '']);
    },
  );

  it('announces differing neighbouring conditions in Hungarian, each with its own icon', async () => {
    const element = await renderFavoriteIcons([clear(20), snow(-1)], 'hu');
    const cards = element.querySelectorAll('li');

    expect(cards[0]?.querySelector('.visually-hidden')?.textContent).toBe('Derült');
    expect(cards[1]?.querySelector('.visually-hidden')?.textContent).toBe('Havazás');
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toContain('clear-day');
    expect(cards[1]?.querySelector('img')?.getAttribute('src')).toContain('snow');
  });

  it('reads each card in order: place, time, condition, then temperature', async () => {
    const element = await renderFavoriteIcons([clear(20), snow(-1)], 'en');
    const text = element.querySelector('li')?.textContent?.replace(/\s+/g, ' ') ?? '';
    const order = ['Budapest', 'Clear', '20°'].map((part) => text.indexOf(part));

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('gives no icon and no condition text to a card whose weather is unavailable', async () => {
    const element = await renderFavoriteIcons(
      [clear(20), { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' }],
      'en',
    );
    const cards = element.querySelectorAll('li');

    expect(cards[1]?.querySelector('img')).toBeNull();
    expect(cards[1]?.querySelector('.visually-hidden')).toBeNull();
    expect(cards[1]?.textContent).toContain('Weather unavailable');
  });

  it('shows visible favorites with converted temperatures and independent unavailability', async () => {
    const results: WeatherBatchItem[] = [
      {
        status: 'available',
        data: {
          unitSystem: 'metric',
          units: WEATHER_UNIT_PROFILES.metric,
          location: { ...budapest, timezone: 'Europe/Budapest' },
          temperature: 20,
          weather: { condition: 'clear', isDay: false, intensity: null },
          observedAt: '2026-12-08T20:00:00Z',
          freshness: {
            retrievedAt: '2026-12-08T20:00:00Z',
            staleAt: '2026-12-08T20:15:00Z',
            isStale: false,
          },
        },
      },
      { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    ];
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch: () => of(results) } });
    const store = TestBed.inject(FavoritesStore);
    store.add(budapest);
    store.add(szeged);
    TestBed.inject(TemperatureUnitPreference).unit.set('f');
    const fixture = TestBed.createComponent(Favorites);
    await fixture.whenStable();
    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('li');

    expect((fixture.nativeElement as HTMLElement).querySelector('section')?.classList).toContain(
      'panel',
    );
    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain('68°');
    expect(cards[0]?.querySelector('app-favorite-atmosphere')?.className).toBe(
      'atmosphere-clear night',
    );
    expect(cards[1]?.querySelector('app-favorite-atmosphere')?.className).toBe(
      'atmosphere-neutral',
    );
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toBe(
      'weather-icons/clear-night.svg',
    );
    expect(cards[0]?.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(cards[0]?.querySelector('.visually-hidden')?.textContent).toBe('Clear');
    expect(cards[0]?.querySelector('.time')?.textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(cards[1]?.textContent).toContain('Weather unavailable');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('button.retry')?.textContent,
    ).toContain('Try again');
  });
});

describe('dashboard favorites synchronization', () => {
  it('follows the saved order without new requests and selects a card on activation', async () => {
    const currentBatch = vi.fn(() => of([]));
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch } });
    const store = TestBed.inject(FavoritesStore);
    store.add(budapest);
    store.add(szeged);
    const fixture = TestBed.createComponent(Favorites);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const headings = (): string[] =>
      [...element.querySelectorAll('h3')].map((heading) => heading.textContent?.trim() ?? '');

    expect(headings()).toEqual(['Example Budapest', 'Example Szeged']);

    store.move(1, 0);
    await fixture.whenStable();

    expect(headings()).toEqual(['Example Szeged', 'Example Budapest']);
    expect(currentBatch).toHaveBeenCalledTimes(1);

    const open = element.querySelector<HTMLButtonElement>('button.open');
    expect(open?.getAttribute('aria-label')).toBe('Show weather for Example Szeged');
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    open?.click();
    await fixture.whenStable();

    expect(scroll).toHaveBeenCalled();
    scroll.mockRestore();
    expect(TestBed.inject(SelectedLocation).location()).toEqual(szeged);
    expect(element.querySelector('[role=status]')?.textContent).toBe('Example Szeged selected.');
  });

  it('switches card names and countries with the language without new weather requests', async () => {
    const currentBatch = vi.fn(() => of([]));
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch } });
    const language = TestBed.inject(LanguageService);
    language.setLanguage('hu');
    TestBed.inject(FavoritesStore).add(berlin);
    const fixture = TestBed.createComponent(Favorites);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const place = (): string[] =>
      [element.querySelector('h3'), element.querySelector('h3 + p')].map(
        (node) => node?.textContent?.trim() ?? '',
      );

    expect(place()).toEqual(['Berlin', 'Németország']);

    language.setLanguage('en');
    await fixture.whenStable();

    expect(place()).toEqual(['Berlin', 'Germany']);
    expect(element.textContent).not.toContain('Land Berlin');
    expect(element.querySelector('button.open')?.getAttribute('aria-label')).toBe(
      'Show weather for Berlin',
    );
    expect(currentBatch).toHaveBeenCalledTimes(1);
  });

  it('renders nothing for an empty list', async () => {
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch: () => of([]) } });
    const fixture = TestBed.createComponent(Favorites);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).children).toHaveLength(0);
  });
});

describe('dashboard favorites limit', () => {
  function save(count: number): FavoritesStore {
    const store = TestBed.inject(FavoritesStore);
    store.restore(
      Array.from({ length: count }, (_, index) => ({
        location: { ...budapest, id: `HU:${index}.0000:19.0000`, name: `Example ${index + 1}` },
      })),
    );

    return store;
  }

  async function renderDashboard(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Favorites);
    await fixture.whenStable();

    return fixture.nativeElement as HTMLElement;
  }

  it.each([
    [1, 1],
    [5, 4],
  ])('renders %i favorites as %i cards with a matching count', async (count, shown) => {
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch: () => of([]) } });
    save(count);
    const element = await renderDashboard();

    expect(element.querySelectorAll('li.card')).toHaveLength(shown);
    expect(element.querySelector('ul.grid')?.getAttribute('data-count')).toBe(String(shown));
  });

  it('hides the section when no favorites are saved', async () => {
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch: () => of([]) } });
    save(0);
    const element = await renderDashboard();

    expect(element.children).toHaveLength(0);
  });

  it('shows the first four favorites in saved order and follows reordering', async () => {
    const currentBatch = vi.fn((locations: readonly unknown[]) => of(locations.map(() => snow(2))));
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch } });
    const store = save(10);
    const fixture = TestBed.createComponent(Favorites);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const headings = (): string[] =>
      [...element.querySelectorAll('h3')].map((heading) => heading.textContent?.trim() ?? '');

    expect(headings()).toEqual(['Example 1', 'Example 2', 'Example 3', 'Example 4']);
    expect(currentBatch.mock.calls[0]?.[0]).toHaveLength(4);

    store.move(9, 0);
    await fixture.whenStable();

    expect(headings()).toEqual(['Example 10', 'Example 1', 'Example 2', 'Example 3']);
    expect(currentBatch.mock.calls.map(([locations]) => locations.length)).toEqual([4, 1]);
  });

  it('lists every favorite on the Favorites page and explains the dashboard limit', async () => {
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch: () => of([]) } });
    save(7);
    const fixture = TestBed.createComponent(FavoritesManager);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('li.card')).toHaveLength(7);
    expect(element.querySelector('.section-divider')).not.toBeNull();
  });
});

describe('favorites management', () => {
  it('removes a favorite with the distinct action', async () => {
    const store = TestBed.inject(FavoritesStore);
    store.add(budapest);
    store.add(szeged);
    const fixture = TestBed.createComponent(FavoritesManager);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    element.querySelector<HTMLButtonElement>('button.remove')?.click();
    await fixture.whenStable();

    expect(store.entries().map((entry) => entry.location.name)).toEqual(['Example Szeged']);
    expect(element.querySelector('[role=status]')?.textContent).toContain(
      'Example Budapest was removed',
    );
  });

  it('names each favorite by place and country only, in the active language', async () => {
    const language = TestBed.inject(LanguageService);
    language.setLanguage('hu');
    TestBed.inject(FavoritesStore).add(berlin);
    const fixture = TestBed.createComponent(FavoritesManager);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const place = (): string => element.querySelector('.place')?.textContent ?? '';

    expect(place()).toContain('Németország');
    expect(place()).not.toContain('Land Berlin');

    language.setLanguage('en');
    await fixture.whenStable();

    expect(element.querySelector('.place .detail')?.textContent).toBe('Germany');
    expect(place()).not.toContain('Land Berlin');
  });

  it('shows guidance when no favorites are saved', async () => {
    const fixture = TestBed.createComponent(FavoritesManager);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No favorite locations yet.',
    );
  });
});

describe('Favorites page weather cards', () => {
  it('shows weather for all favorites and keeps controls when one is unavailable', async () => {
    const currentBatch = vi.fn((locations: readonly unknown[]) =>
      of(
        locations.length === 2
          ? [snow(-2), { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' } as const]
          : [snow(-2)],
      ),
    );
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch } });
    const store = TestBed.inject(FavoritesStore);
    store.add(budapest);
    store.add(szeged);
    const fixture = TestBed.createComponent(FavoritesManager);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const cards = element.querySelectorAll('li');

    expect(currentBatch).toHaveBeenCalledTimes(1);
    expect(currentBatch.mock.calls[0]?.[0]).toHaveLength(2);
    expect(cards[0]?.querySelector('.temperature')?.textContent).toBe('-2°');
    expect(cards[0]?.querySelector('data.temperature')?.getAttribute('value')).toBe('-2');
    expect(cards[0]?.querySelector('time.time')?.getAttribute('datetime')).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
    expect(cards[0]?.querySelector('.condition')?.textContent).toBe('Snow');
    expect(cards[0]?.querySelector('.time')?.textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(cards[0]?.querySelector('app-favorite-atmosphere')?.className).toBe('atmosphere-snow');
    expect(cards[1]?.textContent).toContain('Weather unavailable');
    expect(cards[1]?.querySelector('app-favorite-atmosphere')?.className).toBe(
      'atmosphere-neutral',
    );
    expect(cards[1]?.querySelectorAll('button.action')).toHaveLength(2);
    expect(element.querySelector('button.retry')).not.toBeNull();

    TestBed.inject(TemperatureUnitPreference).unit.set('f');
    store.move(1, 0);
    await fixture.whenStable();

    expect(element.querySelectorAll('li')[1]?.querySelector('.temperature')?.textContent).toBe(
      '28°',
    );
    expect(currentBatch).toHaveBeenCalledTimes(1);
  });

  it('reuses page weather on the dashboard and stops requesting later favorites after leaving', async () => {
    const currentBatch = vi.fn((locations: readonly unknown[]) => of(locations.map(() => snow(1))));
    TestBed.overrideProvider(WeatherApi, { useValue: { currentBatch } });
    const store = TestBed.inject(FavoritesStore);
    store.add(budapest);
    store.add(szeged);
    const page = TestBed.createComponent(FavoritesManager);
    await page.whenStable();
    page.destroy();
    const dashboard = TestBed.createComponent(Favorites);
    await dashboard.whenStable();

    expect(currentBatch).toHaveBeenCalledTimes(1);
    expect(
      (dashboard.nativeElement as HTMLElement).querySelector('data.temperature')?.textContent,
    ).toBe('1°');

    TestBed.inject(FavoriteWeather).retry();
    await dashboard.whenStable();

    expect(currentBatch).toHaveBeenCalledTimes(2);
    expect(currentBatch.mock.calls[1]?.[0]).toHaveLength(2);
  });
});
