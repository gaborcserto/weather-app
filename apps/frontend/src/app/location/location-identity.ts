import type { GeographicExtent } from '@weather-news/contracts';

import { InvalidResponseError, number, record, UnknownRecord } from '../core/http/decode';
import type { LocationTranslations } from './location';

/** The parts of a location its settlement identity depends on. */
export interface LocalityIdentity {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly extent?: GeographicExtent;
  readonly translations?: LocationTranslations;
}

function degrees(source: UnknownRecord, name: keyof GeographicExtent, limit: number, path: string) {
  const value = number(source[name], `${path}.${name}`);

  if (Math.abs(value) > limit) {
    throw new InvalidResponseError(`${path}.${name}`);
  }

  return value;
}

/** Decodes an untrusted extent; a box whose south edge lies above its north edge is invalid. */
export function geographicExtent(value: unknown, path: string): GeographicExtent {
  const source = record(value, path);
  const extent = {
    south: degrees(source, 'south', 90, path),
    west: degrees(source, 'west', 180, path),
    north: degrees(source, 'north', 90, path),
    east: degrees(source, 'east', 180, path),
  };

  if (extent.south > extent.north) {
    throw new InvalidResponseError(path);
  }

  return extent;
}

/** Decodes an extent that may be absent; `undefined` stays absent. */
export function optionalExtent(value: unknown, path: string): GeographicExtent | undefined {
  return value === undefined ? undefined : geographicExtent(value, path);
}

/**
 * Compares place names across providers and languages' typographic variants: case, diacritics,
 * punctuation and spacing are ignored ("Győr" and "Gyor", "Saint-Étienne" and "Saint Etienne").
 */
export function comparablePlaceName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Every comparable name a location is known by, across the languages resolved for it. */
function comparableNames(location: LocalityIdentity): Set<string> {
  const translated = Object.values(location.translations ?? {}).map((details) => details.name);

  return new Set([location.name, ...translated].map(comparablePlaceName));
}

function shareName(a: LocalityIdentity, b: LocalityIdentity): boolean {
  const names = comparableNames(a);

  return [...comparableNames(b)].some((name) => names.has(name));
}

function contains(extent: GeographicExtent, point: LocalityIdentity): boolean {
  const withinLatitude = point.latitude >= extent.south && point.latitude <= extent.north;
  const withinLongitude =
    extent.west <= extent.east
      ? point.longitude >= extent.west && point.longitude <= extent.east
      : point.longitude >= extent.west || point.longitude <= extent.east;

  return withinLatitude && withinLongitude;
}

/**
 * Whether two locations denote the same settlement. Identical identities always match. Otherwise
 * the country and one comparable name, in any resolved language, must agree, and one location
 * must lie inside the other's settlement extent: a search result's centre inside the extent of
 * the place a device position was named as, for example. Without an extent there is no reliable evidence, so locations with
 * different coordinates stay distinct; same-named places elsewhere and neighbouring settlements
 * with other names are never merged.
 */
export function sameLocality(a: LocalityIdentity, b: LocalityIdentity): boolean {
  if (a.id === b.id) {
    return true;
  }

  if (a.countryCode !== b.countryCode) {
    return false;
  }

  if (!shareName(a, b)) {
    return false;
  }

  return (
    (a.extent !== undefined && contains(a.extent, b)) ||
    (b.extent !== undefined && contains(b.extent, a))
  );
}
