import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { WEATHER_UNIT_PROFILES, type WeatherBatchItem } from '@weather-news/contracts';

import { SavedLocation } from '../location/location';
import { TemperatureUnitPreference } from '../weather/temperature';
import { WeatherApi } from '../weather/weather-api';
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

describe('dashboard favorite cards', () => {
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

    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain('68°');
    expect(cards[0]?.classList).toContain('night');
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toBe(
      'weather-icons/clear-night.svg',
    );
    expect(cards[0]?.querySelector('.time')?.textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(cards[1]?.textContent).toContain('Weather unavailable');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('button.retry')?.textContent,
    ).toContain('Try again');
  });
});

describe('favorites management', () => {
  it('hides a favorite without deleting it and removes it with the distinct action', async () => {
    const store = TestBed.inject(FavoritesStore);
    store.add(budapest);
    store.add(szeged);
    const fixture = TestBed.createComponent(FavoritesManager);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    element.querySelector<HTMLInputElement>('input[type=checkbox]')?.click();
    await fixture.whenStable();

    expect(store.entries()).toHaveLength(2);
    expect(store.visibleEntries().map((entry) => entry.location.name)).toEqual(['Example Szeged']);
    expect(element.querySelector('.summary')?.textContent).toContain('1 of 2');

    element.querySelector<HTMLButtonElement>('button.remove')?.click();
    await fixture.whenStable();

    expect(store.entries().map((entry) => entry.location.name)).toEqual(['Example Szeged']);
    expect(element.querySelector('[role=status]')?.textContent).toContain(
      'Example Budapest was removed',
    );
  });

  it('shows guidance when no favorites are saved', async () => {
    const fixture = TestBed.createComponent(FavoritesManager);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No favorite locations yet.',
    );
  });
});
