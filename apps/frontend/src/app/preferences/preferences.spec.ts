import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FavoritesStore } from '../favorites/favorites-store';
import { LanguageService } from '../language.service';
import { missingLanguages, toSavedLocation } from '../location/location';
import { SelectedLocation } from '../location/selected-location';
import { NewsSources } from '../news/news-sources';
import { ThemeService } from '../theme.service';
import { TemperatureUnitPreference } from '../weather/temperature';
import {
  DEFAULT_LOCATION,
  DEFAULT_PREFERENCES,
  LEGACY_KEYS,
  parsePreferences,
  PREFERENCES_KEY,
  readPreferences,
} from './preferences';
import { PreferencesSync } from './preferences-sync';

const budapest = {
  id: 'ignored',
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 47.49801,
  longitude: 19.03991,
  timezone: 'Europe/Budapest',
  administrativeAreas: ['Budapest'],
};

function stored(): Record<string, unknown> {
  return JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null') as Record<string, unknown>;
}

describe('preferences', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
  });

  it('returns defaults for missing or non-object documents', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences([1, 2])).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('dark')).toEqual(DEFAULT_PREFERENCES);
  });

  it('defaults to English, the light theme and Budapest', () => {
    expect(DEFAULT_PREFERENCES).toMatchObject({
      language: null,
      theme: 'light',
      lastLocation: DEFAULT_LOCATION,
    });
  });

  it('names Budapest as Geocoding does, in both languages, so nothing has to be resolved', () => {
    const match = {
      id: 3054643,
      name: 'Budapest',
      latitude: 47.49835,
      longitude: 19.04045,
      country: 'Hungary',
      countryCode: 'HU',
      timezone: 'Europe/Budapest',
      administrativeAreas: ['Budapest'],
    };

    expect(DEFAULT_LOCATION).toMatchObject({ ...toSavedLocation(match, 'en'), translations: {} });
    expect(DEFAULT_LOCATION.translations?.hu?.country).toBe('Magyarország');
    expect(missingLanguages(DEFAULT_LOCATION)).toEqual([]);
    expect(parsePreferences({ lastLocation: DEFAULT_LOCATION }).lastLocation).toEqual(
      DEFAULT_LOCATION,
    );
  });

  it('falls back to Budapest for a missing, null or invalid last location', () => {
    expect(parsePreferences({}).lastLocation).toEqual(DEFAULT_LOCATION);
    expect(parsePreferences({ lastLocation: null }).lastLocation).toEqual(DEFAULT_LOCATION);
    expect(
      parsePreferences({ lastLocation: { ...budapest, latitude: 'north' } }).lastLocation,
    ).toEqual(DEFAULT_LOCATION);
    expect(parsePreferences({ theme: 'blue' }).theme).toBe('light');
  });

  it('resets only the invalid fields of a stored document', () => {
    const preferences = parsePreferences({
      language: 'de',
      theme: 'dark',
      temperatureUnit: 'kelvin',
      newsSources: ['dw-en', '', 7, 'dw-en', 'x'.repeat(65), 'telex'],
    });

    expect(preferences.language).toBeNull();
    expect(preferences.theme).toBe('dark');
    expect(preferences.temperatureUnit).toBe('c');
    expect(preferences.newsSources).toEqual(['dw-en', 'telex']);
  });

  it('recomputes location identity and drops invalid favorites individually', () => {
    const preferences = parsePreferences({
      lastLocation: budapest,
      favorites: [
        { location: budapest, visible: false },
        { location: { ...budapest, countryCode: 'hu' } },
        { location: { ...budapest, latitude: 91 } },
        { location: { ...budapest, name: '' } },
        'corrupt',
      ],
    });

    expect(preferences.lastLocation?.id).toBe('HU:47.4980:19.0399');
    expect(preferences.favorites).toHaveLength(1);
    expect(preferences.favorites[0]).not.toHaveProperty('visible');
  });

  it('keeps a stored settlement extent and origin, and drops only a corrupt extent', () => {
    const extent = { south: 47.35, west: 18.93, north: 47.61, east: 19.34 };
    const preferences = parsePreferences({
      lastLocation: { ...budapest, extent, origin: 'position' },
      favorites: [
        { location: { ...budapest, extent: { ...extent, north: 'far' } }, visible: true },
        { location: { ...budapest, origin: 'satellite' }, visible: true },
      ],
    });

    expect(preferences.lastLocation).toMatchObject({ extent, origin: 'position' });
    expect(preferences.favorites.map((entry) => entry.location)).toEqual([
      expect.not.objectContaining({ extent: expect.anything() }),
      expect.not.objectContaining({ origin: expect.anything() }),
    ]);
  });

  it('restores bilingual names and the place ID with the stable identity', () => {
    const translations = {
      hu: { name: 'Budapest', country: 'Magyarország', administrativeAreas: ['Budapest'] },
      en: { name: 'Budapest', country: 'Hungary', administrativeAreas: ['Budapest'] },
    };
    const preferences = parsePreferences({
      lastLocation: { ...budapest, placeId: 3054643, translations },
      favorites: [{ location: { ...budapest, placeId: 3054643, translations } }],
    });

    expect(preferences.lastLocation).toMatchObject({
      id: 'HU:47.4980:19.0399',
      name: 'Budapest',
      placeId: 3054643,
      translations,
    });
    expect(preferences.favorites[0]?.location).toEqual(preferences.lastLocation);
  });

  it('keeps legacy and partially or corruptly translated locations usable', () => {
    const hu = { name: 'Budapest', country: 'Magyarország', administrativeAreas: [] };
    const preferences = parsePreferences({
      favorites: [
        { location: budapest },
        { location: { ...budapest, latitude: 1, translations: { hu } } },
        {
          location: {
            ...budapest,
            latitude: 2,
            placeId: -4,
            translations: { hu, en: { name: '', country: 1 }, de: hu },
          },
        },
        { location: { ...budapest, latitude: 3, translations: 'broken' } },
      ],
    });
    const locations = preferences.favorites.map((entry) => entry.location);

    expect(locations).toHaveLength(4);
    expect(locations[0]).not.toHaveProperty('translations');
    expect(locations[0]).not.toHaveProperty('placeId');
    expect(locations[1]?.translations).toEqual({ hu });
    expect(locations[2]?.translations).toEqual({ hu });
    expect(locations[2]).not.toHaveProperty('placeId');
    expect(locations[3]).not.toHaveProperty('translations');
  });

  it('keeps the stored news source selection order', () => {
    expect(parsePreferences({ newsSources: ['telex', 'cnn', '444'] }).newsSources).toEqual([
      'telex',
      'cnn',
      '444',
    ]);
  });

  it('bounds stored lists to their limits', () => {
    const favorites = Array.from({ length: 25 }, (_, index) => ({
      location: { ...budapest, latitude: index },
    }));
    const newsSources = Array.from({ length: 15 }, (_, index) => `source-${index}`);
    const preferences = parsePreferences({ favorites, newsSources });

    expect(preferences.favorites).toHaveLength(20);
    expect(preferences.newsSources).toHaveLength(10);
  });

  it('migrates the legacy language and theme keys', () => {
    localStorage.setItem(LEGACY_KEYS.language, 'hu');
    localStorage.setItem(LEGACY_KEYS.theme, 'dark');

    expect(readPreferences(localStorage)).toEqual({
      ...DEFAULT_PREFERENCES,
      language: 'hu',
      theme: 'dark',
    });
  });

  it('falls back to defaults for unparseable JSON', () => {
    localStorage.setItem(PREFERENCES_KEY, '{not json');

    expect(readPreferences(localStorage)).toEqual(DEFAULT_PREFERENCES);
  });

  it('starts a first visit in English, light and on Budapest, whatever the browser prefers', () => {
    const language = vi.spyOn(navigator, 'language', 'get').mockReturnValue('hu-HU');

    try {
      TestBed.inject(PreferencesSync).start();
      TestBed.tick();

      expect(TestBed.inject(LanguageService).language()).toBe('en');
      expect(document.documentElement.lang).toBe('en');
      expect(TestBed.inject(ThemeService).preference()).toBe('light');
      expect(document.documentElement.dataset['theme']).toBe('light');
      expect(TestBed.inject(SelectedLocation).location()).toEqual(DEFAULT_LOCATION);
      expect(stored()).toMatchObject({ language: null, theme: 'light' });
    } finally {
      language.mockRestore();
    }
  });

  it('keeps every valid stored preference, the system theme included', () => {
    const szeged = { ...budapest, name: 'Szeged', latitude: 46.253, longitude: 20.1414 };
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ version: 1, language: 'hu', theme: 'system', lastLocation: szeged }),
    );
    TestBed.inject(PreferencesSync).start();
    TestBed.tick();

    expect(TestBed.inject(LanguageService).language()).toBe('hu');
    expect(TestBed.inject(ThemeService).preference()).toBe('system');
    expect(document.documentElement.dataset['theme']).toBeUndefined();
    expect(TestBed.inject(SelectedLocation).location()?.name).toBe('Szeged');
  });

  it('restores every store at startup and replaces the legacy keys', () => {
    localStorage.setItem(LEGACY_KEYS.language, 'hu');
    localStorage.setItem(LEGACY_KEYS.theme, 'light');
    TestBed.inject(PreferencesSync).start();
    TestBed.tick();

    expect(TestBed.inject(LanguageService).language()).toBe('hu');
    expect(TestBed.inject(ThemeService).preference()).toBe('light');
    expect(stored()).toMatchObject({ version: 1, language: 'hu', theme: 'light' });
    expect(localStorage.getItem(LEGACY_KEYS.language)).toBeNull();
    expect(localStorage.getItem(LEGACY_KEYS.theme)).toBeNull();
  });

  it('writes one versioned document when any preference changes', () => {
    TestBed.inject(PreferencesSync).start();
    TestBed.tick();
    TestBed.inject(TemperatureUnitPreference).unit.set('f');
    TestBed.inject(FavoritesStore).restore([{ location: { ...budapest, id: 'HU:x' } }]);
    TestBed.inject(SelectedLocation).select({ ...budapest, id: 'HU:x' });
    TestBed.inject(NewsSources).restoreEnabled(['dw-en']);
    TestBed.tick();

    const document = stored();
    expect(document).toMatchObject({ version: 1, language: null, temperatureUnit: 'f' });
    expect(document['newsSources']).toEqual(['dw-en']);
    expect(parsePreferences(document).favorites[0]?.location.name).toBe('Budapest');
    expect(parsePreferences(document).lastLocation?.countryCode).toBe('HU');
  });

  it('persists the favorites order and restores it, with an existing document left intact', () => {
    const located = { ...budapest, latitude: 47.5, longitude: 19.04, timezone: null };
    const szeged = { ...budapest, name: 'Szeged', latitude: 46.253, longitude: 20.1414 };
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({
        version: 1,
        theme: 'dark',
        lastLocation: located,
        favorites: [{ location: budapest, visible: false }, { location: szeged }],
      }),
    );
    TestBed.inject(PreferencesSync).start();
    TestBed.tick();
    const store = TestBed.inject(FavoritesStore);

    expect(store.entries().map((entry) => entry.location.name)).toEqual(['Budapest', 'Szeged']);
    expect(TestBed.inject(SelectedLocation).location()).toMatchObject({ timezone: null });

    store.move(1, 0);
    store.add({ ...located, id: 'HU:47.5000:19.0400', name: 'Budapest (located)' });
    TestBed.tick();

    const restored = parsePreferences(stored());
    expect(stored()).toMatchObject({ theme: 'dark' });
    expect(restored.favorites.map((entry) => entry.location.name)).toEqual([
      'Szeged',
      'Budapest',
      'Budapest (located)',
    ]);
    expect(stored()['favorites']).toHaveLength(3);
  });

  it('starts without storage when browser storage is blocked', () => {
    const storage = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    try {
      expect(() => TestBed.inject(PreferencesSync).start()).not.toThrow();
      TestBed.inject(FavoritesStore).add({ ...budapest, id: 'HU:x' });
      expect(() => TestBed.tick()).not.toThrow();
      expect(TestBed.inject(FavoritesStore).entries()).toHaveLength(1);
      expect(TestBed.inject(SelectedLocation).location()).toEqual(DEFAULT_LOCATION);
      expect(TestBed.inject(ThemeService).preference()).toBe('light');
    } finally {
      storage.mockRestore();
    }
  });

  it('keeps working when storage writes fail', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    TestBed.inject(PreferencesSync).start();
    TestBed.inject(ThemeService).setPreference('dark');

    expect(() => TestBed.tick()).not.toThrow();
    expect(TestBed.inject(ThemeService).preference()).toBe('dark');
    setItem.mockRestore();
  });
});
