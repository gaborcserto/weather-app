import {
  BadRequestException,
  Body,
  Controller,
  HttpException,
  Logger,
  Get,
  Inject,
  Post,
  HttpCode,
  Query,
  Req,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ApiBadRequestResponse,
  ApiBadGatewayResponse,
  ApiBody,
  ApiExtraModels,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiGatewayTimeoutResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  catchError,
  defer,
  firstValueFrom,
  throwError,
  throwIfEmpty,
  timeout,
  TimeoutError,
} from 'rxjs';

import { tcpTimeout } from '@weather-news/backend-common';
import {
  WEATHER_BATCH_LIMIT,
  normalizeUnitSystem,
  weatherPatterns,
  type WeatherLocationRequest,
  type WeatherTcpRequest,
  type WeatherBatchTcpRequest,
  type WeatherResponse,
  type CurrentWeatherSummary,
  type WeatherBatchResponse,
} from '@weather-news/contracts';

import { ApiErrorModel } from '../openapi/models/common.models';
import {
  AvailableBatchItemModel,
  CurrentWeatherSummaryModel,
  WeatherBatchRequestModel,
  WeatherBatchResponseModel,
  WeatherResponseModel,
  UnavailableBatchItemModel,
  AvailableCurrentModel,
  UnavailableWeatherModel,
  AvailableForecastModel,
  AvailablePrecedingDayModel,
  AvailableAirQualityModel,
} from '../openapi/models/weather.models';
import { transportFailureCause } from '../transport-error';
import { isWeatherErrorCode, WEATHER_ERROR_STATUSES } from './weather-error-status';

type CorrelatedRequest = Request & { requestId: string };

@Controller('api/v1/weather')
@ApiTags('Weather')
@ApiExtraModels(
  ApiErrorModel,
  AvailableCurrentModel,
  UnavailableWeatherModel,
  AvailableForecastModel,
  AvailablePrecedingDayModel,
  AvailableAirQualityModel,
  AvailableBatchItemModel,
  UnavailableBatchItemModel,
)
export class WeatherController {
  private readonly logger = new Logger(WeatherController.name);

  constructor(@Inject('WEATHER') private readonly client: ClientProxy) {}

  @Get()
  @ApiOperation({ operationId: 'getWeatherForecast', summary: 'Get current weather and forecast' })
  @ApiQuery({
    name: 'latitude',
    required: true,
    type: Number,
    minimum: -90,
    maximum: 90,
    example: 47.4979,
  })
  @ApiQuery({
    name: 'longitude',
    required: true,
    type: Number,
    minimum: -180,
    maximum: 180,
    example: 19.0402,
  })
  @ApiQuery({ name: 'name', required: true, minLength: 1, maxLength: 100, example: 'Budapest' })
  @ApiQuery({ name: 'country', required: true, minLength: 1, maxLength: 100, example: 'Hungary' })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    minLength: 2,
    maxLength: 2,
    pattern: '^[A-Z]{2}$',
    example: 'HU',
  })
  @ApiQuery({
    name: 'unitSystem',
    required: false,
    enum: ['metric', 'imperial'],
    example: 'metric',
    description: 'Omitting this value selects metric units.',
  })
  @ApiOkResponse({
    type: WeatherResponseModel,
    description:
      'Current, forecast and air quality sections can be independently available or unavailable. Forecast data contains up to 14 local calendar dates.',
    example: {
      unitSystem: 'metric',
      units: {
        temperature: 'celsius',
        windSpeed: 'kilometers-per-hour',
        precipitation: 'millimeters',
        pressure: 'hectopascals',
        visibility: 'kilometers',
        percentage: 'percent',
        windDirection: 'degrees',
        uvIndex: 'uv-index',
        airQualityIndex: 'european-aqi',
        concentration: 'micrograms-per-cubic-meter',
      },
      location: {
        latitude: 47.4979,
        longitude: 19.0402,
        name: 'Budapest',
        country: 'Hungary',
        countryCode: 'HU',
        timezone: 'Europe/Budapest',
      },
      current: { status: 'unavailable', reason: 'NO_DATA' },
      forecast: {
        status: 'available',
        data: [],
        freshness: {
          retrievedAt: '2026-01-01T10:00:00.000Z',
          staleAt: '2026-01-01T10:15:00.000Z',
          isStale: false,
        },
      },
      airQuality: { status: 'unavailable', reason: 'PROVIDER_TIMEOUT' },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiNotFoundResponse({ type: ApiErrorModel, description: 'No usable weather data is available.' })
  @ApiBadGatewayResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  forecast(@Query() query: unknown, @Req() request: CorrelatedRequest): Promise<WeatherResponse> {
    return this.send(weatherPatterns.forecast, {
      requestId: request.requestId,
      location: parseLocation(query, true),
    });
  }

  @Get('current')
  @ApiOperation({ operationId: 'getCurrentWeather', summary: 'Get current weather conditions' })
  @ApiQuery({
    name: 'latitude',
    required: true,
    type: Number,
    minimum: -90,
    maximum: 90,
    example: 47.4979,
  })
  @ApiQuery({
    name: 'longitude',
    required: true,
    type: Number,
    minimum: -180,
    maximum: 180,
    example: 19.0402,
  })
  @ApiQuery({ name: 'name', required: true, minLength: 1, maxLength: 100, example: 'Budapest' })
  @ApiQuery({ name: 'country', required: true, minLength: 1, maxLength: 100, example: 'Hungary' })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    minLength: 2,
    maxLength: 2,
    pattern: '^[A-Z]{2}$',
    example: 'HU',
  })
  @ApiQuery({
    name: 'unitSystem',
    required: false,
    enum: ['metric', 'imperial'],
    example: 'metric',
    description: 'Omitting this value selects metric units.',
  })
  @ApiOkResponse({
    type: CurrentWeatherSummaryModel,
    example: {
      unitSystem: 'metric',
      units: {
        temperature: 'celsius',
        windSpeed: 'kilometers-per-hour',
        precipitation: 'millimeters',
        pressure: 'hectopascals',
        visibility: 'kilometers',
        percentage: 'percent',
        windDirection: 'degrees',
        uvIndex: 'uv-index',
        airQualityIndex: 'european-aqi',
        concentration: 'micrograms-per-cubic-meter',
      },
      location: {
        latitude: 47.4979,
        longitude: 19.0402,
        name: 'Budapest',
        country: 'Hungary',
        countryCode: 'HU',
        timezone: 'Europe/Budapest',
      },
      temperature: 18.4,
      weather: { condition: 'partly-cloudy', intensity: null, isDay: true },
      observedAt: '2026-01-01T10:00:00.000Z',
      freshness: {
        retrievedAt: '2026-01-01T10:00:00.000Z',
        staleAt: '2026-01-01T10:15:00.000Z',
        isStale: false,
      },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiNotFoundResponse({
    type: ApiErrorModel,
    description: 'No usable current weather data is available.',
  })
  @ApiBadGatewayResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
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
  @ApiOperation({
    operationId: 'getCurrentWeatherBatch',
    summary: 'Get current conditions for several locations',
  })
  @ApiBody({
    type: WeatherBatchRequestModel,
    examples: {
      budapest: {
        value: {
          locations: [
            {
              latitude: 47.4979,
              longitude: 19.0402,
              name: 'Budapest',
              country: 'Hungary',
              countryCode: 'HU',
            },
          ],
          unitSystem: 'metric',
        },
      },
    },
  })
  @ApiOkResponse({
    type: WeatherBatchResponseModel,
    description:
      'Each result corresponds to its requested location and is independently available or unavailable.',
    example: { results: [{ status: 'unavailable', reason: 'NO_DATA' }] },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  batch(@Body() body: unknown, @Req() request: CorrelatedRequest): Promise<WeatherBatchResponse> {
    if (
      !isRecord(body) ||
      Object.keys(body).some((key) => !['locations', 'unitSystem'].includes(key)) ||
      !Array.isArray(body.locations) ||
      body.locations.length < 1 ||
      body.locations.length > WEATHER_BATCH_LIMIT
    ) {
      throw new BadRequestException();
    }

    let unitSystem: ReturnType<typeof normalizeUnitSystem>;

    try {
      unitSystem = normalizeUnitSystem(body.unitSystem);
    } catch {
      throw new BadRequestException();
    }

    const locations = body.locations.map((location: unknown) => ({
      ...parseLocation(location, false),
      unitSystem,
    }));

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
        catchError((error: unknown) => {
          const code = error instanceof TimeoutError ? 'SERVICE_TIMEOUT' : weatherErrorCode(error);
          this.logger.warn({
            event: 'weather-service-failure',
            requestId: payload.requestId,
            code,
            cause: transportFailureCause(error),
          });

          return throwError(() => new HttpException({ code }, WEATHER_ERROR_STATUSES[code]));
        }),
      ),
    );
  }
}

function weatherErrorCode(error: unknown): keyof typeof WEATHER_ERROR_STATUSES {
  if (
    isRecord(error) &&
    typeof error.code === 'string' &&
    isWeatherErrorCode(error.code) &&
    error.code !== 'SERVICE_UNAVAILABLE' &&
    error.code !== 'SERVICE_TIMEOUT'
  ) {
    return error.code;
  }

  return 'SERVICE_UNAVAILABLE';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseLocation(value: unknown, query: boolean): WeatherLocationRequest {
  if (
    !isRecord(value) ||
    (!query && 'unitSystem' in value) ||
    Object.keys(value).some(
      (key) =>
        !['latitude', 'longitude', 'name', 'country', 'countryCode', 'unitSystem'].includes(key),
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

  let unitSystem: ReturnType<typeof normalizeUnitSystem>;

  try {
    unitSystem = normalizeUnitSystem(value.unitSystem);
  } catch {
    throw new BadRequestException();
  }

  return {
    unitSystem,
    latitude,
    longitude,
    name: value.name,
    country: value.country,
    countryCode: value.countryCode,
  };
}
