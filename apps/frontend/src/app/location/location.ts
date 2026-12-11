import type { GeocodingLocation, GeographicExtent } from '@weather-news/contracts';

import type { Language } from '../language.service';

/** How a location was found; absent means search. Position-named places come from OpenStreetMap. */
export type LocationOrigin = 'search' | 'position';

/** The application languages, in the order their names are preferred as a fallback. */
export const LOCATION_LANGUAGES: readonly Language[] = ['hu', 'en'];

/** A place's display names in one language, as Geocoding returned them for that language. */
export interface LocalizedLocationDetails {
  readonly name: string;
  readonly country: string;
  /** Display names for disambiguation, as returned by Geocoding. */
  readonly administrativeAreas: readonly string[];
}

/**
 * Names resolved per application language. A present entry is final, even when the provider fell
 * back to an English or native name for that language; an absent entry is not yet resolved.
 */
export type LocationTranslations = Readonly<Partial<Record<Language, LocalizedLocationDetails>>>;

/**
 * A location that can be used for weather requests. Weather requires a country identity, so
 * search results without a country name and code cannot become saved locations.
 */
export interface SavedLocation extends LocalizedLocationDetails {
  /**
   * Stable identity derived from country and coordinates; never from a display name. The base
   * `name`, `country` and `administrativeAreas` are the names first saved, in whatever language
   * they were found (unknown for locations saved before translations existed). Weather requests
   * send them, so they never change after saving; displays use {@link localizedLocation}.
   */
  readonly id: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
  /** IANA timezone when known; weather responses supply a validated zone later. */
  readonly timezone: string | null;
  /** The settlement's extent when Geocoding reported one; see {@link sameLocality}. */
  readonly extent?: GeographicExtent;
  /** Present only for locations named from the device position. */
  readonly origin?: 'position';
  /** Geocoding's opaque, language-independent place ID, through which other languages are resolved. */
  readonly placeId?: number;
  readonly translations?: LocationTranslations;
}

/** Administrative-area names are bounded so a hostile response or stored value cannot flood the list. */
export const ADMINISTRATIVE_AREA_LIMIT = 10;

const COORDINATE_PRECISION = 4;

/** Place IDs are positive safe integers, as the contract validates them. */
export function isPlaceId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * Stable identity of the exact place: country plus coordinates rounded to about 11 m, never the
 * display name alone. Settlement equivalence across differing coordinates is {@link sameLocality}.
 */
export function locationId(countryCode: string, latitude: number, longitude: number): string {
  return [
    countryCode.toUpperCase(),
    latitude.toFixed(COORDINATE_PRECISION),
    longitude.toFixed(COORDINATE_PRECISION),
  ].join(':');
}

/**
 * The names to show in a language: that language's names, else the other language's, else the
 * names first saved. Names are never translated locally.
 */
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

/** Languages whose names are not yet resolved for the location. */
export function missingLanguages(location: SavedLocation): Language[] {
  return LOCATION_LANGUAGES.filter((language) => !location.translations?.[language]);
}

/**
 * Adds resolved names and the place ID to a location. Identity, coordinates and the base names
 * are kept; names already resolved for a language are kept too, so a late answer cannot replace
 * them.
 */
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

/**
 * Country line of prominent labels such as the weather heading and favorite cards; empty when the
 * country is missing or repeats the place name (Singapore, Monaco). Administrative areas are left
 * to search results, where they tell similar names apart.
 */
export function locationCountry(location: LocalizedLocationDetails): string {
  const country = location.country.trim();

  return country && !samePlaceName(country, location.name) ? country : '';
}

/** Prominent label such as "Berlin, Germany": the place and its country, without regions. */
export function locationLabel(location: LocalizedLocationDetails): string {
  const name = location.name.trim();
  const country = locationCountry(location);

  return name && country ? `${name}, ${country}` : name || country;
}

/** Search-result line such as "Pest, Hungary", omitting a region equal to the place name. */
export function locationDetail(location: LocalizedLocationDetails): string {
  const region = location.administrativeAreas.find((area) => area !== location.name);

  return region ? `${region}, ${location.country}` : location.country;
}

/** A Geocoding match's names, or null when it lacks the country name a saved location requires. */
export function localizedDetails(match: GeocodingLocation): LocalizedLocationDetails | null {
  return match.country
    ? {
        name: match.name,
        country: match.country,
        administrativeAreas: match.administrativeAreas.slice(0, ADMINISTRATIVE_AREA_LIMIT),
      }
    : null;
}

/**
 * Converts a geocoding match in a language into a saved location, or null when it lacks the
 * country identity weather requests require. Names are kept exactly as returned and recorded as
 * that language's names; they are not translated.
 */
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
