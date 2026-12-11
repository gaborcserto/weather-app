import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  GeocodingLocation,
  GeocodingLookupResponse,
  GeocodingReverseResponse,
  GeocodingSearchResponse,
} from '@weather-news/contracts';

import {
  GEOCODING_QUERY_MAX_LENGTH,
  GEOCODING_QUERY_MIN_LENGTH,
  GEOCODING_RESULT_LIMIT,
} from '../core/contract-constants';
import {
  array,
  Decoder,
  field,
  InvalidResponseError,
  nullable,
  number,
  record,
  string,
} from '../core/http/decode';
import { freshness } from '../core/http/freshness';
import { Gateway } from '../core/http/gateway';
import { Language } from '../language.service';
import { ADMINISTRATIVE_AREA_LIMIT, isPlaceId } from './location';
import { optionalExtent } from './location-identity';

/** Unpaired UTF-16 surrogates, which the Gateway rejects. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function placeId(value: unknown, path: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isPlaceId(value)) {
    throw new InvalidResponseError(path);
  }

  return value;
}

function location(value: unknown, path: string): GeocodingLocation {
  const source = record(value, path);
  const extent = field(source, 'extent', optionalExtent, path);
  const id = field(source, 'id', placeId, path);

  return {
    ...(id === undefined ? {} : { id }),
    latitude: field(source, 'latitude', number, path),
    longitude: field(source, 'longitude', number, path),
    name: field(source, 'name', string, path),
    country: field(source, 'country', nullable(string), path),
    countryCode: field(source, 'countryCode', nullable(string), path),
    administrativeAreas: field(
      source,
      'administrativeAreas',
      array(string, ADMINISTRATIVE_AREA_LIMIT),
      path,
    ),
    timezone: field(source, 'timezone', nullable(string), path),
    ...(extent ? { extent } : {}),
  };
}

export const decodeGeocodingSearch: Decoder<GeocodingSearchResponse> = (value, path) => {
  const source = record(value, path);

  return {
    locations: field(source, 'locations', array(location, GEOCODING_RESULT_LIMIT), path),
    freshness: field(source, 'freshness', freshness, path),
  };
};

export const decodeGeocodingReverse: Decoder<GeocodingReverseResponse> = (value, path) => {
  const source = record(value, path);

  return {
    location: field(source, 'location', nullable(location), path),
    freshness: field(source, 'freshness', freshness, path),
  };
};

export const decodeGeocodingLookup: Decoder<GeocodingLookupResponse> = (value, path) => {
  const source = record(value, path);

  return {
    location: field(source, 'location', nullable(location), path),
    freshness: field(source, 'freshness', freshness, path),
  };
};

/** Normalizes user input to the form the Gateway accepts, or null when it is out of bounds. */
export function normalizeGeocodingQuery(input: string): string | null {
  // Same order as the Gateway validator: NFC first, then controls become spaces and ends are trimmed.
  const text = input
    .normalize('NFC')
    .replace(/\p{Cc}/gu, ' ')
    .trim();
  const length = [...text].length;

  if (LONE_SURROGATE.test(text)) {
    return null;
  }

  return length >= GEOCODING_QUERY_MIN_LENGTH && length <= GEOCODING_QUERY_MAX_LENGTH ? text : null;
}

@Injectable({ providedIn: 'root' })
export class GeocodingApi {
  private readonly gateway = inject(Gateway);

  /** Searches by a query already normalized with {@link normalizeGeocodingQuery}. */
  search(
    query: string,
    language: Language,
    limit = GEOCODING_RESULT_LIMIT,
  ): Observable<GeocodingSearchResponse> {
    return this.gateway.get(
      '/v1/geocoding/search',
      { query, language, limit },
      decodeGeocodingSearch,
    );
  }

  /** Names a place found by search in another language, by its stable Geocoding ID. */
  lookup(id: number, language: Language): Observable<GeocodingLookupResponse> {
    return this.gateway.get(`/v1/geocoding/locations/${id}`, { language }, decodeGeocodingLookup);
  }

  /** Names the place containing a position; a null location means no named place is known. */
  reverse(
    latitude: number,
    longitude: number,
    language: Language,
  ): Observable<GeocodingReverseResponse> {
    return this.gateway.get(
      '/v1/geocoding/reverse',
      { latitude, longitude, language },
      decodeGeocodingReverse,
    );
  }
}
