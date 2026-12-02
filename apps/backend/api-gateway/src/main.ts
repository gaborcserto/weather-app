import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  ArgumentsHost,
  Catch,
  ConsoleLogger,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { gatewayAddress } from '@weather-news/backend-common';
import type { ApiErrorResponse } from '@weather-news/contracts';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';

type CorrelatedRequest = Request & { requestId: string };
@Catch()
class SafeExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<CorrelatedRequest>();
    const response = context.getResponse<Response>();
    const statusCode = exception instanceof HttpException ? exception.getStatus() : 500;
    const retryable = statusCode === 503 || statusCode === 504;
    const body: ApiErrorResponse = {
      statusCode,
      code:
        statusCode === 400
          ? 'INVALID_REQUEST'
          : statusCode === 504
            ? 'SERVICE_TIMEOUT'
            : statusCode === 503
              ? 'SERVICE_UNAVAILABLE'
              : statusCode === 404
                ? 'NOT_FOUND'
                : 'INTERNAL_ERROR',
      message:
        statusCode === 400
          ? 'Invalid request'
          : statusCode === 504
            ? 'Service request timed out'
            : statusCode === 503
              ? 'Service unavailable'
              : statusCode === 404
                ? 'Not found'
                : 'Request failed',
      requestId: request.requestId,
      retryable,
    };
    response.status(statusCode).json(body);
  }
}

async function bootstrap(): Promise<void> {
  const address = gatewayAddress();
  const app = await NestFactory.create(AppModule, { logger: new ConsoleLogger({ json: true }) });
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
  app.enableShutdownHooks();
  await app.listen(address.port, address.host);
}

void bootstrap();
