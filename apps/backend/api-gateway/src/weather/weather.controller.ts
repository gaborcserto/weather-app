import {
  BadRequestException,
  Body,
  Controller,
  GatewayTimeoutException,
  Get,
  Inject,
  Post,
  HttpCode,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { tcpTimeout } from '@weather-news/backend-common';
import {
  WEATHER_BATCH_LIMIT,
  weatherPatterns,
  type WeatherLocationRequest,
  type WeatherTcpRequest,
  type WeatherBatchTcpRequest,
  type WeatherResult,
  type CurrentWeatherSummary,
  type WeatherBatchResponse,
} from '@weather-news/contracts';
import {
  catchError,
  defer,
  firstValueFrom,
  throwError,
  throwIfEmpty,
  timeout,
  TimeoutError,
} from 'rxjs';
import type { Request } from 'express';

type CorrelatedRequest = Request & { requestId: string };

@Controller('api/v1/weather')
export class WeatherController {
  constructor(@Inject('WEATHER') private readonly client: ClientProxy) {}

  @Get()
  forecast(@Query() query: unknown, @Req() request: CorrelatedRequest): Promise<WeatherResult> {
    return this.send(weatherPatterns.forecast, {
      requestId: request.requestId,
      location: parseLocation(query, true),
    });
  }

  @Get('current')
  current(
    @Query() query: unknown,
    @Req() request: CorrelatedRequest,
  ): Promise<CurrentWeatherSummary> {
    return this.send(weatherPatterns.current, {
      requestId: request.requestId,
      location: parseLocation(query, true),
    });
  }

  @Post('current/batch')
  @HttpCode(200)
  batch(@Body() body: unknown, @Req() request: CorrelatedRequest): Promise<WeatherBatchResponse> {
    if (
      !isRecord(body) ||
      Object.keys(body).some((key) => key !== 'locations') ||
      !Array.isArray(body.locations) ||
      body.locations.length < 1 ||
      body.locations.length > WEATHER_BATCH_LIMIT
    ) {
      throw new BadRequestException();
    }
    const locations = body.locations.map((location: unknown) => parseLocation(location, false));
    return this.send(weatherPatterns.batch, { requestId: request.requestId, locations });
  }

  private send<T>(
    pattern: string,
    payload: WeatherTcpRequest | WeatherBatchTcpRequest,
  ): Promise<T> {
    return firstValueFrom(
      defer(() => this.client.send<T>(pattern, payload)).pipe(
        throwIfEmpty(),
        timeout(tcpTimeout()),
        catchError((error: unknown) =>
          throwError(() =>
            error instanceof TimeoutError
              ? new GatewayTimeoutException()
              : new ServiceUnavailableException(),
          ),
        ),
      ),
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseLocation(value: unknown, query: boolean): WeatherLocationRequest {
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (key) => !['latitude', 'longitude', 'name', 'country', 'countryCode'].includes(key),
    )
  ) {
    throw new BadRequestException();
  }
  const coordinate = (input: unknown): number => {
    if (query && typeof input === 'string' && /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(input)) {
      return Number(input);
    }
    return typeof input === 'number' ? input : NaN;
  };
  const latitude = coordinate(value.latitude);
  const longitude = coordinate(value.longitude);
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    typeof value.name !== 'string' ||
    value.name.trim() !== value.name ||
    value.name.length < 1 ||
    value.name.length > 100 ||
    typeof value.country !== 'string' ||
    value.country.trim() !== value.country ||
    value.country.length < 1 ||
    value.country.length > 100 ||
    typeof value.countryCode !== 'string' ||
    !/^[A-Z]{2}$/.test(value.countryCode)
  ) {
    throw new BadRequestException();
  }
  return {
    latitude,
    longitude,
    name: value.name,
    country: value.country,
    countryCode: value.countryCode,
  };
}
