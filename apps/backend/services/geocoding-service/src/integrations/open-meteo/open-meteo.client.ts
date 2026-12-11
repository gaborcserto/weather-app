import { Injectable } from '@nestjs/common';

import { providerJsonRequest, ProviderTransportError } from '@weather-news/backend-common';
import {
  isLocationId,
  type GeocodingLanguage,
  type GeocodingLocation,
} from '@weather-news/contracts';

const BASE_URL = 'https://geocoding-api.open-meteo.com/v1/';
const MAX_RESPONSE_BYTES = 128 * 1024;

@Injectable()
export class OpenMeteoGeocodingClient {
  async search(
    query: string,
    language: GeocodingLanguage,
    limit: number,
    signal?: AbortSignal,
  ): Promise<GeocodingLocation[]> {
    const url = new URL('search', BASE_URL);
    url.search = new URLSearchParams({
      name: query,
      language,
      count: String(limit),
      format: 'json',
    }).toString();

    const payload = await providerJsonRequest(url, signal ? undefined : 2800, signal, {
      maxBytes: MAX_RESPONSE_BYTES,
    });

    if (
      !isRecord(payload) ||
      'error' in payload ||
      (payload.results !== undefined && !Array.isArray(payload.results))
    ) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    const results: unknown[] = payload.results ?? [];

    if (results.length > limit) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    return results.map(normalizeLocation);
  }

  /**
   * Names the place with the given stable ID in the language. The provider answers an unknown ID
   * with HTTP 400, which becomes null; an answer for another ID is rejected as invalid.
   */
  async get(
    id: number,
    language: GeocodingLanguage,
    signal?: AbortSignal,
  ): Promise<GeocodingLocation | null> {
    const url = new URL('get', BASE_URL);
    url.search = new URLSearchParams({ id: String(id), language }).toString();

    let payload: unknown;

    try {
      payload = await providerJsonRequest(url, signal ? undefined : 2800, signal, {
        maxBytes: MAX_RESPONSE_BYTES,
      });
    } catch (error) {
      if (error instanceof ProviderTransportError && error.status === 400) {
        return null;
      }

      throw error;
    }

    const location = normalizeLocation(payload);

    if (location.id !== id) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    return location;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeLocation(value: unknown): GeocodingLocation {
  if (
    !isRecord(value) ||
    typeof value.name !== 'string' ||
    !value.name ||
    typeof value.latitude !== 'number' ||
    !Number.isFinite(value.latitude) ||
    Math.abs(value.latitude) > 90 ||
    typeof value.longitude !== 'number' ||
    !Number.isFinite(value.longitude) ||
    Math.abs(value.longitude) > 180
  ) {
    throw new ProviderTransportError('INVALID_RESPONSE');
  }

  const optional = (key: string, emptyIsMissing = false): string | null => {
    const item = value[key];

    if (item === undefined || item === null || (emptyIsMissing && item === '')) {
      return null;
    }

    if (typeof item !== 'string' || !item) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    return item;
  };

  if (value.id !== undefined && !isLocationId(value.id)) {
    throw new ProviderTransportError('INVALID_RESPONSE');
  }

  const countryCode = optional('country_code');
  const timezone = optional('timezone');

  if (countryCode !== null && !/^[A-Z]{2}$/.test(countryCode)) {
    throw new ProviderTransportError('INVALID_RESPONSE');
  }

  if (timezone !== null) {
    if (/^[+-]/.test(timezone)) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone });
    } catch {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }
  }

  return {
    ...(value.id === undefined ? {} : { id: value.id }),
    name: value.name,
    latitude: value.latitude,
    longitude: value.longitude,
    country: optional('country'),
    countryCode,
    timezone,
    administrativeAreas: ['admin1', 'admin2', 'admin3', 'admin4']
      .map((key) => optional(key, true))
      .filter((name): name is string => name !== null),
  };
}
