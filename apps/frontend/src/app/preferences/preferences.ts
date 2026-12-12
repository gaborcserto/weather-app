import { NEWS_SOURCE_ID_MAX_LENGTH, NEWS_SOURCE_SELECTION_LIMIT } from '../core/contract-constants';
import {
  array,
  Decoder,
  field,
  nullable,
  number,
  oneOf,
  record,
  string,
} from '../core/http/decode';
import { FAVORITES_LIMIT, FavoriteEntry } from '../favorites/favorites-store';
import { Language } from '../language.service';
import {
  ADMINISTRATIVE_AREA_LIMIT,
  isPlaceId,
  LocalizedLocationDetails,
  LOCATION_LANGUAGES,
  locationId,
  LocationTranslations,
  SavedLocation,
} from '../location/location';
import { optionalExtent } from '../location/location-identity';
import { ThemePreference } from '../theme.service';
import { TemperatureUnit } from '../weather/temperature';

export const PREFERENCES_KEY = 'weather-app.preferences';
export const PREFERENCES_VERSION = 1;
/** Pre-versioned keys written by earlier builds; migrated once, then removed. */
export const LEGACY_KEYS = {
  language: 'weather-app.language',
  theme: 'weather-app.theme',
} as const;

/**
 * Budapest as Geocoding names it, in both languages, so a first visit loads its weather without a
 * Geocoding request; a later search for Budapest finds the same identity.
 */
export const DEFAULT_LOCATION: SavedLocation = {
  id: locationId('HU', 47.49835, 19.04045),
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
  latitude: 47.49835,
  longitude: 19.04045,
  timezone: 'Europe/Budapest',
  administrativeAreas: ['Budapest'],
  placeId: 3054643,
  translations: {
    en: { name: 'Budapest', country: 'Hungary', administrativeAreas: ['Budapest'] },
    hu: { name: 'Budapest', country: 'Magyarország', administrativeAreas: ['Budapest'] },
  },
};

export interface Preferences {
  /** Null is English until the user chooses a language; the browser language is not followed. */
  readonly language: Language | null;
  readonly theme: ThemePreference;
  readonly temperatureUnit: TemperatureUnit;
  readonly lastLocation: SavedLocation | null;
  readonly favorites: readonly FavoriteEntry[];
  readonly newsSources: readonly string[];
}

export const DEFAULT_PREFERENCES: Preferences = {
  language: null,
  theme: 'light',
  temperatureUnit: 'c',
  lastLocation: DEFAULT_LOCATION,
  favorites: [],
  newsSources: [],
};

const TEXT_MAX_LENGTH = 100;

function text(value: unknown, path: string): string {
  const content = string(value, path);

  if (content.length === 0 || content.length > TEXT_MAX_LENGTH) {
    throw new RangeError(path);
  }

  return content;
}

function coordinate(limit: number): Decoder<number> {
  return (value, path) => {
    const degrees = number(value, path);

    if (Math.abs(degrees) > limit) {
      throw new RangeError(path);
    }

    return degrees;
  };
}

function countryCode(value: unknown, path: string): string {
  const code = string(value, path);

  if (!/^[A-Z]{2}$/.test(code)) {
    throw new RangeError(path);
  }

  return code;
}

/** Decodes one field, falling back to its default when the stored value is invalid. */
function orDefault<T>(decode: Decoder<T>, value: unknown, fallback: T): T {
  try {
    return decode(value, 'preferences');
  } catch {
    return fallback;
  }
}

function localizedDetails(value: unknown, path: string): LocalizedLocationDetails {
  const source = record(value, path);

  return {
    name: field(source, 'name', text, path),
    country: field(source, 'country', text, path),
    administrativeAreas: field(
      source,
      'administrativeAreas',
      array(text, ADMINISTRATIVE_AREA_LIMIT),
      path,
    ),
  };
}

/** Restores each language's names on its own; an invalid language entry is left unresolved. */
function translations(value: unknown): LocationTranslations | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }

  const stored = value as Readonly<Record<string, unknown>>;
  const entries = LOCATION_LANGUAGES.flatMap((language) => {
    const details = orDefault(localizedDetails, stored[language], null);

    return details ? [[language, details] as const] : [];
  });

  return entries.length ? Object.fromEntries(entries) : undefined;
}

/**
 * Rebuilds a stored location; the identity is recomputed rather than trusted from storage. The
 * extent, origin, place ID and translations were added later: documents without them stay
 * valid, and a corrupt value is dropped rather than discarding the location.
 */
function savedLocation(value: unknown, path: string): SavedLocation {
  const source = record(value, path);
  const latitude = field(source, 'latitude', coordinate(90), path);
  const longitude = field(source, 'longitude', coordinate(180), path);
  const code = field(source, 'countryCode', countryCode, path);
  const extent = orDefault(optionalExtent, source['extent'], undefined);
  const names = translations(source['translations']);
  const placeId = source['placeId'];

  return {
    id: locationId(code, latitude, longitude),
    name: field(source, 'name', text, path),
    country: field(source, 'country', text, path),
    countryCode: code,
    latitude,
    longitude,
    timezone: field(source, 'timezone', nullable(text), path),
    administrativeAreas: field(
      source,
      'administrativeAreas',
      array(text, ADMINISTRATIVE_AREA_LIMIT),
      path,
    ),
    ...(extent ? { extent } : {}),
    ...(source['origin'] === 'position' ? { origin: 'position' as const } : {}),
    ...(isPlaceId(placeId) ? { placeId } : {}),
    ...(names ? { translations: names } : {}),
  };
}

function newsSourceId(value: unknown, path: string): string {
  const id = string(value, path);

  if (id.length === 0 || id.length > NEWS_SOURCE_ID_MAX_LENGTH) {
    throw new RangeError(path);
  }

  return id;
}

function favoriteEntry(value: unknown, path: string): FavoriteEntry {
  const source = record(value, path);

  return {
    location: field(source, 'location', savedLocation, path),
  };
}

/** Decodes each item independently so one corrupt entry does not discard the whole list. */
function validItems<T>(value: unknown, decode: Decoder<T>, limit: number): T[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .flatMap((item: unknown, index) => {
      try {
        return [decode(item, `[${index}]`)];
      } catch {
        return [];
      }
    })
    .slice(0, limit);
}

/**
 * Leniently parses a stored preferences document: every field is validated on its own, so a
 * corrupt or newer field resets only that preference.
 */
export function parsePreferences(raw: unknown): Preferences {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return DEFAULT_PREFERENCES;
  }

  const stored = raw as Readonly<Record<string, unknown>>;
  const defaults = DEFAULT_PREFERENCES;

  return {
    language: orDefault(
      nullable(oneOf(['en', 'hu'] as const)),
      stored['language'],
      defaults.language,
    ),
    theme: orDefault(oneOf(['system', 'light', 'dark'] as const), stored['theme'], defaults.theme),
    temperatureUnit: orDefault(
      oneOf(['c', 'f'] as const),
      stored['temperatureUnit'],
      defaults.temperatureUnit,
    ),
    // Nothing clears the selection, so a stored null only means none was ever chosen.
    lastLocation: orDefault(savedLocation, stored['lastLocation'], defaults.lastLocation),
    favorites: validItems(stored['favorites'], favoriteEntry, FAVORITES_LIMIT),
    newsSources: [
      ...new Set(validItems(stored['newsSources'], newsSourceId, NEWS_SOURCE_SELECTION_LIMIT)),
    ],
  };
}

/** Reads the versioned document, or migrates the legacy per-key values when none exists yet. */
export function readPreferences(storage: Storage): Preferences {
  const stored = storage.getItem(PREFERENCES_KEY);

  if (stored !== null) {
    try {
      return parsePreferences(JSON.parse(stored));
    } catch {
      return DEFAULT_PREFERENCES;
    }
  }

  return parsePreferences({
    language: storage.getItem(LEGACY_KEYS.language),
    theme: storage.getItem(LEGACY_KEYS.theme),
  });
}

export function writePreferences(storage: Storage, preferences: Preferences): void {
  storage.setItem(
    PREFERENCES_KEY,
    JSON.stringify({ version: PREFERENCES_VERSION, ...preferences }),
  );
  storage.removeItem(LEGACY_KEYS.language);
  storage.removeItem(LEGACY_KEYS.theme);
}
