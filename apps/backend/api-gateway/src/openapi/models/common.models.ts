import { ApiProperty } from '@nestjs/swagger';

export class ApiErrorModel {
  @ApiProperty({ enum: [400, 404, 500, 502, 503, 504] }) statusCode!: number;
  @ApiProperty({
    enum: [
      'INVALID_REQUEST',
      'NOT_FOUND',
      'SERVICE_UNAVAILABLE',
      'SERVICE_TIMEOUT',
      'INTERNAL_ERROR',
      'NO_DATA',
      'PROVIDER_UNAVAILABLE',
      'PROVIDER_TIMEOUT',
      'PROVIDER_INVALID_RESPONSE',
    ],
    description: 'Stable, sanitized error code suitable for client handling.',
  })
  code!: string;
  @ApiProperty({ description: 'Safe public message; internal exception details are omitted.' })
  message!: string;
  @ApiProperty({
    example: 'request_123',
    description: 'The request correlation identifier returned in the x-request-id header.',
  })
  requestId!: string;
  @ApiProperty({ description: 'True for service unavailable and timeout responses.' })
  retryable!: boolean;
}

export class HealthModel {
  @ApiProperty({ example: 'ok' }) status!: string;
}

export class ReadyModel {
  @ApiProperty({ example: 'ready' }) status!: string;
}

export class PingModel {
  @ApiProperty({ enum: ['weather', 'geocoding', 'calendar', 'news'] }) service!: string;
}

export class FreshnessModel {
  @ApiProperty({
    format: 'date-time',
    description: 'UTC time the current content was retrieved or revalidated.',
  })
  retrievedAt!: string;
  @ApiProperty({ format: 'date-time', description: 'UTC freshness boundary for the content.' })
  staleAt!: string;
  @ApiProperty() isStale!: boolean;
}

export class CoordinatesModel {
  @ApiProperty({ minimum: -90, maximum: 90 }) latitude!: number;
  @ApiProperty({ minimum: -180, maximum: 180 }) longitude!: number;
}
