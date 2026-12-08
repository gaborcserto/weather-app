import { Controller, Logger, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { pingPatterns, type PingRequest, type PingResponse } from '@weather-news/contracts';

import { OpenMeteoClient } from './integrations/open-meteo/open-meteo.client';
import { OpenMeteoWeatherProvider } from './integrations/open-meteo/open-meteo.weather-provider';
import { WeatherController } from './weather/weather.controller';
import { WEATHER_PROVIDER } from './weather/weather.provider';
import { WeatherService } from './weather/weather.service';

@Controller()
export class AppController {
  @MessagePattern(pingPatterns.weather)
  ping(@Payload() request: PingRequest): PingResponse {
    if (typeof request?.requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(request.requestId)) {
      Logger.log({ requestId: request.requestId, event: 'ping' }, 'weather-service');
    }

    return { service: 'weather' };
  }
}

@Module({
  controllers: [AppController, WeatherController],
  providers: [
    OpenMeteoClient,
    OpenMeteoWeatherProvider,
    { provide: WEATHER_PROVIDER, useExisting: OpenMeteoWeatherProvider },
    WeatherService,
  ],
  exports: [OpenMeteoClient, WeatherService],
})
export class AppModule {}
