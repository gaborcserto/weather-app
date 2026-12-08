import {
  Controller,
  Get,
  Inject,
  Module,
  Req,
  ServiceUnavailableException,
  GatewayTimeoutException,
} from '@nestjs/common';
import { ClientProxy, ClientsModule, Transport } from '@nestjs/microservices';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiGatewayTimeoutResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  firstValueFrom,
  Observable,
  map,
  catchError,
  throwError,
  timeout,
  TimeoutError,
} from 'rxjs';

import { serviceAddress, tcpTimeout } from '@weather-news/backend-common';
import {
  pingPatterns,
  serviceNames,
  type PingRequest,
  type PingResponse,
  type ServiceName,
} from '@weather-news/contracts';

import { DailyCalendarController } from './calendar/daily-calendar.controller';
import { HolidaysController } from './calendar/holidays.controller';
import { NamedaysController } from './calendar/namedays.controller';
import { GeocodingController } from './geocoding/geocoding.controller';
import { NewsController } from './news/news.controller';
import { ApiErrorModel, HealthModel, PingModel, ReadyModel } from './openapi/models/common.models';
import { WeatherController } from './weather/weather.controller';

type CorrelatedRequest = Request & { requestId: string };
const limit = tcpTimeout();

@Controller()
@ApiTags('System')
export class AppController {
  constructor(
    @Inject('WEATHER') private readonly weather: ClientProxy,
    @Inject('GEOCODING') private readonly geocoding: ClientProxy,
    @Inject('CALENDAR') private readonly calendar: ClientProxy,
    @Inject('NEWS') private readonly news: ClientProxy,
  ) {}

  private ping(name: ServiceName, requestId: string): Observable<PingResponse> {
    const clients = {
      weather: this.weather,
      geocoding: this.geocoding,
      calendar: this.calendar,
      news: this.news,
    };

    return clients[name].send<PingResponse, PingRequest>(pingPatterns[name], { requestId }).pipe(
      timeout(limit),
      map((response) => {
        if (!response || response.service !== name) {
          throw new Error('Invalid service response');
        }

        return response;
      }),
      catchError((error: unknown) =>
        throwError(() =>
          error instanceof TimeoutError
            ? new GatewayTimeoutException()
            : new ServiceUnavailableException(),
        ),
      ),
    );
  }

  @Get('api/health')
  @ApiOperation({ operationId: 'health', summary: 'Check Gateway liveness' })
  @ApiOkResponse({
    type: HealthModel,
    example: { status: 'ok' },
    description: 'The Gateway process is responding.',
  })
  health(): { status: string } {
    return { status: 'ok' };
  }

  @Get('api/ready')
  @ApiOperation({ operationId: 'readiness', summary: 'Check backend service readiness' })
  @ApiOkResponse({ type: ReadyModel, example: { status: 'ready' } })
  @ApiServiceUnavailableResponse({
    type: ApiErrorModel,
    description: 'A required service is unavailable.',
  })
  async ready(@Req() req: CorrelatedRequest): Promise<{ status: string }> {
    const results = await Promise.allSettled(
      serviceNames.map((name) => firstValueFrom(this.ping(name, req.requestId))),
    );

    if (results.some((result) => result.status === 'rejected')) {
      throw new ServiceUnavailableException();
    }

    return { status: 'ready' };
  }

  @Get('api/v1/weather/ping')
  @ApiOperation({ operationId: 'weatherPing', summary: 'Check Weather service connectivity' })
  @ApiOkResponse({ type: PingModel, example: { service: 'weather' } })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  weatherPing(@Req() req: CorrelatedRequest): Observable<PingResponse> {
    return this.ping('weather', req.requestId);
  }

  @Get('api/v1/geocoding/ping')
  @ApiOperation({ operationId: 'geocodingPing', summary: 'Check Geocoding service connectivity' })
  @ApiOkResponse({ type: PingModel, example: { service: 'geocoding' } })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  geocodingPing(@Req() req: CorrelatedRequest): Observable<PingResponse> {
    return this.ping('geocoding', req.requestId);
  }

  @Get('api/v1/calendar/ping')
  @ApiOperation({ operationId: 'calendarPing', summary: 'Check Calendar service connectivity' })
  @ApiOkResponse({ type: PingModel, example: { service: 'calendar' } })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  calendarPing(@Req() req: CorrelatedRequest): Observable<PingResponse> {
    return this.ping('calendar', req.requestId);
  }

  @Get('api/v1/news/ping')
  @ApiOperation({ operationId: 'newsPing', summary: 'Check News service connectivity' })
  @ApiOkResponse({ type: PingModel, example: { service: 'news' } })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  newsPing(@Req() req: CorrelatedRequest): Observable<PingResponse> {
    return this.ping('news', req.requestId);
  }
}

@Module({
  imports: [
    ClientsModule.register(
      serviceNames.map((name) => ({
        name: name.toUpperCase(),
        transport: Transport.TCP,
        options: serviceAddress(name),
      })),
    ),
  ],
  controllers: [
    AppController,
    WeatherController,
    GeocodingController,
    NamedaysController,
    HolidaysController,
    DailyCalendarController,
    NewsController,
  ],
})
export class AppModule {}
