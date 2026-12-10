import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  ArgumentsHost,
  Catch,
  ConsoleLogger,
  ExceptionFilter,
  HttpException,
  Logger,
  type INestApplication,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { gatewayAddress } from '@weather-news/backend-common';
import type { ApiErrorResponse } from '@weather-news/contracts';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { openApiEnabled } from './openapi/openapi.config';
import { OPENAPI_MODELS } from './openapi';
import { isTransportFailureCause } from './transport-error';
import { isWeatherErrorCode, WEATHER_ERROR_STATUSES } from './weather/weather-error-status';

type CorrelatedRequest = Request & { requestId: string };

const DEFAULT_ERRORS: Record<number, { code: string; message: string }> = {
  400: { code: 'INVALID_REQUEST', message: 'Invalid request' },
  404: { code: 'NOT_FOUND', message: 'Not found' },
  503: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' },
  504: { code: 'SERVICE_TIMEOUT', message: 'Service request timed out' },
};

@Catch()
class SafeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ServiceTransport');

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<CorrelatedRequest>();
    const response = context.getResponse<Response>();
    const statusCode = exception instanceof HttpException ? exception.getStatus() : 500;
    const detail = exception instanceof HttpException ? exception.getResponse() : undefined;
    const reason =
      typeof detail === 'object' &&
      detail !== null &&
      'code' in detail &&
      typeof detail.code === 'string'
        ? detail.code
        : undefined;
    const defaultError = DEFAULT_ERRORS[statusCode] ?? {
      code: 'INTERNAL_ERROR',
      message: 'Request failed',
    };
    const retryable = statusCode === 503 || statusCode === 504;

    if (exception instanceof HttpException && isTransportFailureCause(exception.cause)) {
      this.logger.warn({
        event: 'service-transport-failure',
        requestId: request.requestId,
        statusCode,
        cause: exception.cause,
      });
    }

    const body: ApiErrorResponse = {
      statusCode,
      code:
        reason && isWeatherErrorCode(reason) && WEATHER_ERROR_STATUSES[reason] === statusCode
          ? reason
          : defaultError.code,
      message: defaultError.message,
      requestId: request.requestId,
      retryable,
    };

    response.status(statusCode).json(body);
  }
}

export async function bootstrap(onAcquired?: (app: INestApplication) => void) {
  const address = gatewayAddress();
  const app = await NestFactory.create(AppModule, { logger: new ConsoleLogger({ json: true }) });

  try {
    onAcquired?.(app);
    const logger = new Logger('HTTP');

    app.use((req: CorrelatedRequest, res: Response, next: NextFunction) => {
      const incoming = req.header('x-request-id');

      req.requestId = incoming && /^[a-zA-Z0-9_-]{1,64}$/.test(incoming) ? incoming : randomUUID();
      res.setHeader('x-request-id', req.requestId);
      res.on('finish', () =>
        logger.log({ requestId: req.requestId, method: req.method, statusCode: res.statusCode }),
      );
      next();
    });

    app.useGlobalFilters(new SafeExceptionFilter());

    if (openApiEnabled()) {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle('Weather and News API')
          .setDescription(
            'Public HTTP API for weather, geocoding, calendar and news data. Private service transports are not documented.',
          )
          .setVersion('1.0.0')
          .build(),
        {
          extraModels: [...OPENAPI_MODELS],
          operationIdFactory: (controllerKey, methodKey) => `${controllerKey}_${methodKey}`,
        },
      );

      SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/openapi.json' });
    }

    app.enableShutdownHooks();

    await app.listen(address.port, address.host);
  } catch (error) {
    try {
      await app.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Gateway startup and cleanup failed', {
        cause: cleanupError,
      });
    }

    throw error;
  }

  return app;
}

if (require.main === module) {
  void bootstrap();
}
