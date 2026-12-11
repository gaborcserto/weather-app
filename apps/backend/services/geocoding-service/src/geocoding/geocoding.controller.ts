import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import {
  geocodingPatterns,
  InvalidGeocodingRequestError,
  type GeocodingLookupRequest,
  type GeocodingLookupResponse,
  type GeocodingReverseRequest,
  type GeocodingReverseResponse,
  type GeocodingSearchRequest,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';

import { GeocodingProviderFailure } from './geocoding.provider';
import { GeocodingService } from './geocoding.service';
import { ReverseGeocodingService } from './reverse-geocoding.service';

@Controller()
export class GeocodingController {
  constructor(private readonly geocoding: GeocodingService) {}

  @MessagePattern(geocodingPatterns.search)
  search(@Payload() request: GeocodingSearchRequest): Promise<GeocodingSearchResponse> {
    logRequest(request?.requestId, 'geocoding-request');

    return withRpcErrors(() => this.geocoding.search(request));
  }

  @MessagePattern(geocodingPatterns.lookup)
  lookup(@Payload() request: GeocodingLookupRequest): Promise<GeocodingLookupResponse> {
    logRequest(request?.requestId, 'geocoding-lookup-request');

    return withRpcErrors(() => this.geocoding.lookup(request));
  }
}

@Controller()
export class ReverseGeocodingController {
  constructor(private readonly geocoding: ReverseGeocodingService) {}

  @MessagePattern(geocodingPatterns.reverse)
  reverse(@Payload() request: GeocodingReverseRequest): Promise<GeocodingReverseResponse> {
    logRequest(request?.requestId, 'reverse-geocoding-request');

    return withRpcErrors(() => this.geocoding.reverse(request));
  }
}

/** Logs only well-formed correlation IDs; coordinates and queries are never logged. */
function logRequest(requestId: unknown, event: string): void {
  if (typeof requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(requestId)) {
    Logger.log({ requestId, event }, 'geocoding-service');
  }
}

/** Emits only application-owned RPC codes, never provider or internal error details. */
async function withRpcErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof InvalidGeocodingRequestError) {
      throw new RpcException({ code: 'INVALID_GEOCODING_REQUEST' });
    }

    throw new RpcException({
      code: error instanceof GeocodingProviderFailure ? error.reason : 'INTERNAL_ERROR',
    });
  }
}
