import type { GeocodingLocation, GeographicExtent } from '@weather-news/contracts';

/** How a location was found; absent means search. Position-named places come from OpenStreetMap. */
export type LocationOrigin = 'search' | 'position';

/**
 * A location that can be used for weather requests. Weather requires a country identity, so
 * search results without a country name and code cannot become saved locations.
 */
export interface SavedLocation {
  readonly id: string;
  readonly name: string;
  readonly country: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
  /** IANA timezone when known; weather responses supply a validated zone later. */
  readonly timezone: string | null;
  /** Display names for disambiguation, as returned by Geocoding. */
  readonly administrativeAreas: readonly string[];
  /** The settlement's extent when Geocoding reported one; see {@link sameLocality}. */
  readonly extent?: GeographicExtent;
  /** Present only for locations named from the device position. */
  readonly origin?: 'position';
}

/** Administrative-area names are bounded so a hostile response or stored value cannot flood the list. */
export const ADMINISTRATIVE_AREA_LIMIT = 10;

const COORDINATE_PRECISION = 4;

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

/** Secondary line such as "Pest, Hungary", omitting a region equal to the place name. */
export function locationDetail(
  location: Pick<SavedLocation, 'name' | 'country' | 'administrativeAreas'>,
): string {
  const region = location.administrativeAreas.find((area) => area !== location.name);

  return region ? `${region}, ${location.country}` : location.country;
}

/**
 * Converts a geocoding match into a saved location, or null when it lacks the country identity
 * weather requests require. Names are kept exactly as returned; they are not translated.
 */
export function toSavedLocation(
  match: GeocodingLocation,
  origin: LocationOrigin = 'search',
): SavedLocation | null {
  const { name, country, countryCode, latitude, longitude, timezone, extent } = match;

  if (!country || !countryCode || !/^[A-Z]{2}$/i.test(countryCode)) {
    return null;
  }

  const code = countryCode.toUpperCase();

  return {
    id: locationId(code, latitude, longitude),
    name,
    country,
    countryCode: code,
    latitude,
    longitude,
    timezone,
    administrativeAreas: match.administrativeAreas,
    ...(extent ? { extent } : {}),
    ...(origin === 'position' ? { origin } : {}),
  };
}
