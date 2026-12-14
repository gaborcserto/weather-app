import type { GeocodingLocation, GeographicExtent } from '@weather-news/contracts';

import type { Language } from '../language.service';

/** How a location was found; absent means search. Position-named places come from OpenStreetMap. */
export type LocationOrigin = 'search' | 'position';

export const LOCATION_LANGUAGES: readonly Language[] = ['hu', 'en'];

export interface LocalizedLocationDetails {
  readonly name: string;
  readonly country: string;
  readonly administrativeAreas: readonly string[];
}

/**
 * Names resolved per application language. A present entry is final, even when the provider fell
 * back to an English or native name for that language; an absent entry is not yet resolved.
 */
export type LocationTranslations = Readonly<Partial<Record<Language, LocalizedLocationDetails>>>;

// Weather requires a country identity, so results without a country cannot be saved.
export interface SavedLocation extends LocalizedLocationDetails {
  // Base names are those first saved, in whatever language; weather requests send them, so they
  // never change. Displays use {@link localizedLocation}.
  readonly id: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
  /** IANA timezone when known; weather responses supply a validated zone later. */
  readonly timezone: string | null;
  readonly extent?: GeographicExtent;
  readonly origin?: 'position';
  readonly placeId?: number;
  readonly translations?: LocationTranslations;
}

/** Administrative-area names are bounded so a hostile response or stored value cannot flood the list. */
export const ADMINISTRATIVE_AREA_LIMIT = 10;

const COORDINATE_PRECISION = 4;

export function isPlaceId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// Coordinates are rounded to about 11 m; settlement equivalence is {@link sameLocality}.
export function locationId(countryCode: string, latitude: number, longitude: number): string {
  return [
    countryCode.toUpperCase(),
    latitude.toFixed(COORDINATE_PRECISION),
    longitude.toFixed(COORDINATE_PRECISION),
  ].join(':');
}

// Names are never translated locally.
export function localizedLocation(
  location: SavedLocation,
  language: Language,
): LocalizedLocationDetails {
  const { translations } = location;
  const fallback = LOCATION_LANGUAGES.find((candidate) => translations?.[candidate]);

  return (
    translations?.[language] ??
    (fallback ? translations?.[fallback] : undefined) ?? {
      name: location.name,
      country: location.country,
      administrativeAreas: location.administrativeAreas,
    }
  );
}

export function missingLanguages(location: SavedLocation): Language[] {
  return LOCATION_LANGUAGES.filter((language) => !location.translations?.[language]);
}

// Names already resolved are kept, so a late answer cannot replace them.
export function withTranslations(
  location: SavedLocation,
  translations: LocationTranslations,
  placeId?: number,
): SavedLocation {
  const id = location.placeId ?? placeId;

  return {
    ...location,
    ...(id === undefined ? {} : { placeId: id }),
    translations: { ...translations, ...location.translations },
  };
}

function samePlaceName(first: string, second: string): boolean {
  return first.trim().localeCompare(second.trim(), undefined, { sensitivity: 'base' }) === 0;
}

// Empty when the country repeats the place name (Singapore, Monaco).
export function locationCountry(location: LocalizedLocationDetails): string {
  const country = location.country.trim();

  return country && !samePlaceName(country, location.name) ? country : '';
}

export function locationLabel(location: LocalizedLocationDetails): string {
  const name = location.name.trim();
  const country = locationCountry(location);

  return name && country ? `${name}, ${country}` : name || country;
}

export function locationDetail(location: LocalizedLocationDetails): string {
  const region = location.administrativeAreas.find((area) => area !== location.name);

  return region ? `${region}, ${location.country}` : location.country;
}

export function localizedDetails(match: GeocodingLocation): LocalizedLocationDetails | null {
  return match.country
    ? {
        name: match.name,
        country: match.country,
        administrativeAreas: match.administrativeAreas.slice(0, ADMINISTRATIVE_AREA_LIMIT),
      }
    : null;
}

export function toSavedLocation(
  match: GeocodingLocation,
  language: Language,
  origin: LocationOrigin = 'search',
): SavedLocation | null {
  const { countryCode, latitude, longitude, timezone, extent } = match;
  const details = localizedDetails(match);

  if (!details || !countryCode || !/^[A-Z]{2}$/i.test(countryCode)) {
    return null;
  }

  const code = countryCode.toUpperCase();

  return {
    id: locationId(code, latitude, longitude),
    ...details,
    countryCode: code,
    latitude,
    longitude,
    timezone,
    ...(extent ? { extent } : {}),
    ...(origin === 'position' ? { origin } : {}),
    ...(isPlaceId(match.id) ? { placeId: match.id } : {}),
    translations: { [language]: details },
  };
}
