import { Controller, Logger, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { pingPatterns, type PingRequest, type PingResponse } from '@weather-news/contracts';

import { GeocodingController, ReverseGeocodingController } from './geocoding/geocoding.controller';
import { GEOCODING_PROVIDER, REVERSE_GEOCODING_PROVIDER } from './geocoding/geocoding.provider';
import { GeocodingService } from './geocoding/geocoding.service';
import { ReverseGeocodingService } from './geocoding/reverse-geocoding.service';
import { NominatimReverseClient } from './integrations/nominatim/nominatim.client';
import { NominatimReverseProvider } from './integrations/nominatim/nominatim.reverse-provider';
import { OpenMeteoGeocodingClient } from './integrations/open-meteo/open-meteo.client';
import { OpenMeteoGeocodingProvider } from './integrations/open-meteo/open-meteo.geocoding-provider';

@Controller()
export class AppController {
  @MessagePattern(pingPatterns.geocoding)
  ping(@Payload() request: PingRequest): PingResponse {
    if (typeof request?.requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)) {
      Logger.log({ requestId: request.requestId, event: 'ping' }, 'geocoding-service');
    }

    return { service: 'geocoding' };
  }
}

@Module({
  controllers: [AppController, GeocodingController, ReverseGeocodingController],
  providers: [
    GeocodingService,
    OpenMeteoGeocodingClient,
    OpenMeteoGeocodingProvider,
    { provide: GEOCODING_PROVIDER, useExisting: OpenMeteoGeocodingProvider },
    ReverseGeocodingService,
    NominatimReverseClient,
    NominatimReverseProvider,
    { provide: REVERSE_GEOCODING_PROVIDER, useExisting: NominatimReverseProvider },
  ],
})
export class AppModule {}
