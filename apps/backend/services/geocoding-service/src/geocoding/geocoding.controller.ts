import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import {
  geocodingPatterns,
  InvalidGeocodingRequestError,
  type GeocodingSearchRequest,
  type GeocodingSearchResponse,
} from '@weather-news/contracts';

import { GeocodingProviderFailure } from './geocoding.provider';
import { GeocodingService } from './geocoding.service';

@Controller()
export class GeocodingController {
  constructor(private readonly geocoding: GeocodingService) {}

  @MessagePattern(geocodingPatterns.search)
  async search(@Payload() request: GeocodingSearchRequest): Promise<GeocodingSearchResponse> {
    if (typeof request?.requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)) {
      Logger.log({ requestId: request.requestId, event: 'geocoding-request' }, 'geocoding-service');
    }

    try {
      return await this.geocoding.search(request);
    } catch (error) {
      if (error instanceof InvalidGeocodingRequestError) {
        throw new RpcException({ code: 'INVALID_GEOCODING_REQUEST' });
      }

      throw new RpcException({
        code: error instanceof GeocodingProviderFailure ? error.reason : 'INTERNAL_ERROR',
      });
    }
  }
}
