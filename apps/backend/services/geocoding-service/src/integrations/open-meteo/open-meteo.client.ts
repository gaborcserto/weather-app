import { Injectable } from '@nestjs/common';

import { providerJsonRequest, ProviderTransportError } from '@weather-news/backend-common';
import type { GeocodingLanguage, GeocodingLocation } from '@weather-news/contracts';

import { geocodingConfig } from '../../config/geocoding.config';

@Injectable()
export class OpenMeteoGeocodingClient {
  private readonly timeoutMs = geocodingConfig().providerTimeoutMs;

  async search(
    query: string,
    language: GeocodingLanguage,
    limit: number,
    signal?: AbortSignal,
  ): Promise<GeocodingLocation[]> {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.search = new URLSearchParams({
      name: query,
      language,
      count: String(limit),
      format: 'json',
    }).toString();

    const payload = await providerJsonRequest(url, this.timeoutMs, signal, 128 * 1024);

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
