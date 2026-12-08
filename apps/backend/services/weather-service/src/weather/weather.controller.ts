import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import {
  weatherPatterns,
  WEATHER_BATCH_LIMIT,
  type WeatherTcpRequest,
  type WeatherBatchTcpRequest,
  type WeatherBatchResponse,
  type CurrentWeatherSummary,
  type WeatherResponse,
  type WeatherUnavailableReason,
} from '@weather-news/contracts';

import { WeatherService, WeatherUnavailableError } from './weather.service';
import { summarizeCurrentWeather } from './weather.summary';

@Controller()
export class WeatherController {
  constructor(private readonly weather: WeatherService) {}

  @MessagePattern(weatherPatterns.forecast)
  async forecast(@Payload() request: WeatherTcpRequest): Promise<WeatherResponse> {
    this.log(request.requestId);

    try {
      return await this.weather.getWeather(request.location, request.requestId);
    } catch (error) {
      throw new RpcException({ code: failureReason(error) });
    }
  }

  @MessagePattern(weatherPatterns.current)
  async current(@Payload() request: WeatherTcpRequest): Promise<CurrentWeatherSummary> {
    this.log(request.requestId);

    try {
      return await this.currentFor(request.location, request.requestId);
    } catch (error) {
      throw new RpcException({ code: failureReason(error) });
    }
  }

  @MessagePattern(weatherPatterns.batch)
  async batch(@Payload() request: WeatherBatchTcpRequest): Promise<WeatherBatchResponse> {
    this.log(request.requestId);

    if (
      !Array.isArray(request.locations) ||
      request.locations.length < 1 ||
      request.locations.length > WEATHER_BATCH_LIMIT
    ) {
      throw new RpcException('Invalid weather request');
    }

    const results = await Promise.all(
      request.locations.map(async (location) => {
        try {
          return {
            status: 'available' as const,
            data: await this.currentFor(location, request.requestId),
          };
        } catch (error) {
          return { status: 'unavailable' as const, reason: failureReason(error) };
        }
      }),
    );

    return { results };
  }

  private async currentFor(
    location: WeatherTcpRequest['location'],
    requestId: string,
  ): Promise<CurrentWeatherSummary> {
    const result = await this.weather.getWeather(location, requestId);

    if (result.current.status === 'unavailable') {
      throw new WeatherUnavailableError(result.current.reason);
    }

    return summarizeCurrentWeather(result);
  }

  private log(requestId: string): void {
    if (typeof requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(requestId)) {
      Logger.log({ requestId, event: 'weather-request' }, 'weather-service');
    }
  }
}

function failureReason(error: unknown): WeatherUnavailableReason {
  return error instanceof WeatherUnavailableError ? error.reason : 'INTERNAL_ERROR';
}
