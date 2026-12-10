import { Injectable, Logger } from '@nestjs/common';

import { providerJsonRequest, ProviderTransportError } from '@weather-news/backend-common';
import type {
  GeocodingLocation,
  GeocodingReverseRequest,
  GeographicExtent,
} from '@weather-news/contracts';

import { reverseGeocodingProviderConfig } from '../../config/geocoding.config';

const REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const MAX_RESPONSE_BYTES = 64 * 1024;
/** Settlement-level detail: a city, town or village rather than a street address. */
const SETTLEMENT_ZOOM = '10';
/** Address parts naming the place itself, most specific settlement type first. */
const PLACE_KEYS = ['city', 'town', 'village', 'municipality', 'hamlet'] as const;
/** Address parts used as disambiguating administrative areas, smallest first. */
const AREA_KEYS = ['county', 'state_district', 'state', 'region'] as const;
/** Bounds names to the application's stored text limit. */
const NAME_MAX_LENGTH = 100;
/**
 * Settlement extents wider than this (in degrees of latitude or longitude) are not passed on: no
 * settlement is that large, so such a box would be a provider anomaly rather than an identity hint.
 */
const EXTENT_MAX_SPAN = 5;

type Coordinates = Pick<GeocodingReverseRequest, 'latitude' | 'longitude' | 'language'>;

/**
 * Nominatim (OpenStreetMap) reverse lookup at settlement level. The response is validated and
 * mapped into an application location that keeps the requested coordinates and the settlement's
 * extent; Nominatim place IDs and OSM types never leave this adapter. Data © OpenStreetMap contributors (ODbL).
 */
@Injectable()
export class NominatimReverseClient {
  private readonly config = reverseGeocodingProviderConfig();
  private readonly userAgent = this.config.userAgent;

  constructor() {
    if (!this.config.contactConfigured) {
      new Logger(NominatimReverseClient.name).warn(
        'REVERSE_GEOCODING_CONTACT is not set; set it before using the public Nominatim service in production',
      );
    }
  }

  async reverse(request: Coordinates, signal?: AbortSignal): Promise<GeocodingLocation | null> {
    const url = new URL(REVERSE_URL);
    url.search = new URLSearchParams({
      format: 'jsonv2',
      lat: String(request.latitude),
      lon: String(request.longitude),
      zoom: SETTLEMENT_ZOOM,
      addressdetails: '1',
      'accept-language': request.language,
    }).toString();

    const payload = await providerJsonRequest(url, signal ? undefined : 2800, signal, {
      maxBytes: MAX_RESPONSE_BYTES,
      headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
    });

    return normalizePlace(payload, request);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function boundedText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() && value.length <= NAME_MAX_LENGTH
    ? value
    : null;
}

function degrees(value: unknown, limit: number): number | null {
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;

  return Number.isFinite(parsed) && Math.abs(parsed) <= limit ? parsed : null;
}

/**
 * Maps Nominatim's `[south, north, west, east]` bounding box of the found settlement; a missing,
 * malformed or implausibly large box yields no extent.
 */
export function settlementExtent(value: unknown): GeographicExtent | undefined {
  if (!Array.isArray(value) || value.length !== 4) {
    return undefined;
  }

  const [south, north, west, east] = [
    degrees(value[0], 90),
    degrees(value[1], 90),
    degrees(value[2], 180),
    degrees(value[3], 180),
  ];

  if (south === null || north === null || west === null || east === null || south > north) {
    return undefined;
  }

  const width = west <= east ? east - west : 360 - west + east;

  return north - south <= EXTENT_MAX_SPAN && width <= EXTENT_MAX_SPAN
    ? { south, west, north, east }
    : undefined;
}

/** Maps a Nominatim response; an `error` body (for example at sea) means no named place. */
export function normalizePlace(payload: unknown, request: Coordinates): GeocodingLocation | null {
  if (!isRecord(payload)) {
    throw new ProviderTransportError('INVALID_RESPONSE');
  }

  if (typeof payload['error'] === 'string') {
    return null;
  }

  const address = payload['address'];

  if (!isRecord(address)) {
    throw new ProviderTransportError('INVALID_RESPONSE');
  }

  const name = PLACE_KEYS.map((key) => boundedText(address[key])).find((text) => text !== null);
  const country = boundedText(address['country']);
  const code = address['country_code'];

  if (!name || !country || typeof code !== 'string' || !/^[a-z]{2}$/i.test(code)) {
    return null;
  }

  const areas = AREA_KEYS.map((key) => boundedText(address[key])).filter(
    (area): area is string => area !== null && area !== name,
  );

  const extent = settlementExtent(payload['boundingbox']);

  return {
    name,
    latitude: request.latitude,
    longitude: request.longitude,
    country,
    countryCode: code.toUpperCase(),
    administrativeAreas: [...new Set(areas)],
    timezone: null,
    ...(extent ? { extent } : {}),
  };
}
