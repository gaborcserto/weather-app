import {
  BadRequestException,
  Controller,
  GatewayTimeoutException,
  Get,
  Inject,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ApiBadRequestResponse,
  ApiExtraModels,
  ApiGatewayTimeoutResponse,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  getSchemaPath,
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
  calendarPatterns,
  InvalidNamedaysRequestError,
  validateNamedaysRequest,
  type NamedaysResponse,
  type NamedaysTcpRequest,
} from '@weather-news/contracts';

import {
  NamedaysResponseModel,
  UnsupportedNamedaysResponseModel,
} from '../openapi/models/calendar.models';
import { ApiErrorModel } from '../openapi/models/common.models';

@Controller('api/v1/calendar')
@ApiTags('Calendar')
@ApiExtraModels(ApiErrorModel, NamedaysResponseModel, UnsupportedNamedaysResponseModel)
export class NamedaysController {
  constructor(@Inject('CALENDAR') private readonly client: ClientProxy) {}

  @Get('namedays')
  @ApiOperation({
    operationId: 'getNamedays',
    summary: 'Get namedays for a country and calendar date',
  })
  @ApiQuery({
    name: 'date',
    required: true,
    format: 'date',
    example: '2026-12-08',
    description: 'The selected location’s Gregorian local calendar date in YYYY-MM-DD form.',
  })
  @ApiQuery({
    name: 'countryCode',
    required: true,
    minLength: 2,
    maxLength: 2,
    pattern: '^[A-Z]{2}$',
    example: 'HU',
    description: 'Two uppercase letters; support depends on the nameday dataset.',
  })
  @ApiOkResponse({
    description:
      'Returns names when the country/date combination is supported; otherwise supported is false.',
    content: {
      'application/json': {
        schema: {
          oneOf: [
            { $ref: getSchemaPath(NamedaysResponseModel) },
            { $ref: getSchemaPath(UnsupportedNamedaysResponseModel) },
          ],
        },
        examples: {
          supported: {
            summary: 'Supported country and date',
            value: {
              date: '2026-12-08',
              countryCode: 'HU',
              supported: true,
              primary: ['Example Name'],
              secondary: [],
            },
          },
          unsupported: {
            summary: 'Unsupported country',
            value: { date: '2026-12-08', countryCode: 'US', supported: false },
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({ type: ApiErrorModel })
  @ApiServiceUnavailableResponse({ type: ApiErrorModel })
  @ApiGatewayTimeoutResponse({ type: ApiErrorModel })
  @ApiInternalServerErrorResponse({ type: ApiErrorModel })
  get(
    @Query() query: unknown,
    @Req() request: Request & { requestId: string },
  ): Promise<NamedaysResponse> {
    if (
      !isRecord(query) ||
      Object.keys(query).some((key) => !['date', 'countryCode'].includes(key))
    ) {
      throw new BadRequestException();
    }

    let input;

    try {
      input = validateNamedaysRequest(query);
    } catch (error) {
      if (error instanceof InvalidNamedaysRequestError) {
        throw new BadRequestException();
      }

      throw error;
    }

    const payload: NamedaysTcpRequest = { requestId: request.requestId, ...input };

    return firstValueFrom(
      defer(() =>
        this.client.send<NamedaysResponse, NamedaysTcpRequest>(calendarPatterns.namedays, payload),
      ).pipe(
        throwIfEmpty(),
        timeout(tcpTimeout()),
        catchError((error: unknown) =>
          throwError(() =>
            isRecord(error) && error.code === 'INVALID_NAMEDAYS_REQUEST'
              ? new BadRequestException()
              : error instanceof TimeoutError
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
