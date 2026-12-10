import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FavoritesStore } from '../favorites/favorites-store';
import { LanguageService } from '../language.service';
import { SelectedLocation } from '../location/selected-location';
import { NewsSources } from '../news/news-sources';
import { ThemeService } from '../theme.service';
import { TemperatureUnitPreference } from '../weather/temperature';
import {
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
    expect(preferences.favorites[0]?.visible).toBe(false);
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
    TestBed.inject(FavoritesStore).restore([
      { location: { ...budapest, id: 'HU:x' }, visible: true },
    ]);
    TestBed.inject(SelectedLocation).select({ ...budapest, id: 'HU:x' });
    TestBed.inject(NewsSources).restoreEnabled(['dw-en']);
    TestBed.tick();

    const document = stored();
    expect(document).toMatchObject({ version: 1, language: null, temperatureUnit: 'f' });
    expect(document['newsSources']).toEqual(['dw-en']);
    expect(parsePreferences(document).favorites[0]?.location.name).toBe('Budapest');
    expect(parsePreferences(document).lastLocation?.countryCode).toBe('HU');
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
