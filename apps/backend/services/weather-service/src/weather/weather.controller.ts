import { Controller, Logger } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import {
  weatherPatterns,
  WEATHER_BATCH_LIMIT,
  type WeatherTcpRequest,
  type WeatherBatchTcpRequest,
  type WeatherBatchResponse,
  type CurrentWeatherSummary,
  type WeatherResult,
} from '@weather-news/contracts';
import { WeatherService } from './weather.service';
import { summarizeCurrentWeather } from './weather.normalizer';

@Controller()
export class WeatherController {
  constructor(private readonly weather: WeatherService) {}

  @MessagePattern(weatherPatterns.forecast)
  forecast(@Payload() request: WeatherTcpRequest): Promise<WeatherResult> {
    this.log(request.requestId);
    return this.weather.getWeather(request.location);
  }

  @MessagePattern(weatherPatterns.current)
  async current(@Payload() request: WeatherTcpRequest): Promise<CurrentWeatherSummary> {
    this.log(request.requestId);
    return this.currentFor(request.location);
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
          return { status: 'available' as const, data: await this.currentFor(location) };
        } catch {
          return { status: 'unavailable' as const };
        }
      }),
    );
    return { results };
  }

  private async currentFor(
    location: WeatherTcpRequest['location'],
  ): Promise<CurrentWeatherSummary> {
    const result = await this.weather.getWeather(location);
    if (result.current === null) {
      throw new RpcException('Current weather unavailable');
    }
    return summarizeCurrentWeather(result);
  }

  private log(requestId: string): void {
    if (typeof requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(requestId)) {
      Logger.log({ requestId, event: 'weather-request' }, 'weather-service');
    }
  }
}
