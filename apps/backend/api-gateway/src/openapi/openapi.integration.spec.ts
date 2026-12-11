import { expect, it } from 'vitest';

import { startGateway, requestGateway } from '../test-support/gateway-transport';
import { withCleanup } from '../test-support/transport-lifecycle';

const publicPaths = [
  '/api/health',
  '/api/ready',
  '/api/v1/calendar/day',
  '/api/v1/calendar/holidays',
  '/api/v1/calendar/namedays',
  '/api/v1/calendar/ping',
  '/api/v1/geocoding/locations/{id}',
  '/api/v1/geocoding/ping',
  '/api/v1/geocoding/reverse',
  '/api/v1/geocoding/search',
  '/api/v1/news/articles',
  '/api/v1/news/ping',
  '/api/v1/news/sources',
  '/api/v1/weather',
  '/api/v1/weather/current',
  '/api/v1/weather/current/batch',
  '/api/v1/weather/ping',
];

interface OpenApiSchema {
  type?: string;
  nullable?: boolean;
  required?: string[];
  enum?: unknown[];
  default?: unknown;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  format?: string;
  example?: unknown;
  $ref?: string;
  properties?: Record<string, OpenApiSchema>;
  items?: OpenApiSchema;
  oneOf?: OpenApiSchema[];
  discriminator?: { propertyName: string; mapping?: Record<string, string> };
}

interface OpenApiResponse {
  description?: string;
  content?: Record<string, { schema?: OpenApiSchema; examples?: Record<string, unknown> }>;
}

interface OpenApiOperation {
  operationId: string;
  parameters?: Array<{
    name: string;
    in: string;
    required?: boolean;
    schema?: OpenApiSchema;
  }>;
  requestBody?: { content?: Record<string, { schema?: OpenApiSchema }> };
  responses: Record<string, OpenApiResponse>;
}

interface GatewayOpenApiDocument {
  info: { title: string; description: string; version: string };
  paths: Record<string, Record<string, OpenApiOperation>>;
  components: { schemas: Record<string, OpenApiSchema> };
}

function assertPublicRouteCoverage(document: GatewayOpenApiDocument): void {
  expect(Object.keys(document.paths).sort()).toEqual(publicPaths);
  const operations = Object.values(document.paths).flatMap((methods) => Object.values(methods));
  expect(new Set(operations.map((operation) => operation.operationId)).size).toBe(
    publicPaths.length,
  );

  for (const [path, methods] of Object.entries(document.paths)) {
    for (const operation of Object.values(methods)) {
      expect(operation.operationId).toBeTruthy();
      expect(operation.responses['200']).toBeDefined();
    }
    expect(Object.keys(methods)).toEqual(
      path === '/api/v1/weather/current/batch' ? ['post'] : ['get'],
    );
  }

  const serialized = JSON.stringify(document);
  expect(serialized).not.toContain('news.articles.get');
  expect(serialized).not.toContain('127.0.0.1');
  for (const reference of serialized.matchAll(/#\/components\/schemas\/([^"\\]+)/g)) {
    expect(document.components.schemas).toHaveProperty(reference[1]);
  }
}

function assertWeatherSchemas(document: GatewayOpenApiDocument): void {
  const schemas = document.components.schemas;

  expect(schemas.WeatherUnitsModel.properties).toMatchObject({
    temperature: { enum: ['celsius', 'fahrenheit'], type: 'string' },
    windSpeed: { enum: ['kilometers-per-hour', 'miles-per-hour'], type: 'string' },
    precipitation: { enum: ['millimeters', 'inches'], type: 'string' },
    pressure: { enum: ['hectopascals', 'inches-of-mercury'], type: 'string' },
    visibility: { enum: ['kilometers', 'miles'], type: 'string' },
    percentage: { enum: ['percent'], type: 'string' },
    windDirection: { enum: ['degrees'], type: 'string' },
    uvIndex: { enum: ['uv-index'], type: 'string' },
  });

  expect(Object.keys(document.paths['/api/v1/weather'].get.responses)).toEqual(
    expect.arrayContaining(['200', '400', '404', '500', '502', '503', '504']),
  );
  expect(document.paths['/api/v1/weather/current/batch'].post.requestBody).toMatchObject({
    content: {
      'application/json': { schema: { $ref: '#/components/schemas/WeatherBatchRequestModel' } },
    },
  });
  expect(schemas.WeatherBatchRequestModel.properties?.locations).toMatchObject({
    minItems: 1,
    maxItems: 10,
  });
  expect(schemas.WeatherResponseModel.properties?.current.discriminator).toEqual({
    propertyName: 'status',
    mapping: {
      available: '#/components/schemas/AvailableCurrentModel',
      unavailable: '#/components/schemas/UnavailableWeatherModel',
    },
  });
  expect(schemas.CurrentWeatherModel.properties?.temperature).toMatchObject({
    type: 'number',
    nullable: true,
  });
  expect(schemas.AvailableForecastModel.properties?.data.maxItems).toBe(14);
  expect(schemas.WeatherBatchResponseModel.properties?.results.items?.discriminator).toEqual({
    propertyName: 'status',
    mapping: {
      available: '#/components/schemas/AvailableBatchItemModel',
      unavailable: '#/components/schemas/UnavailableBatchItemModel',
    },
  });
}

function assertGeocodingAndCalendarSchemas(document: GatewayOpenApiDocument): void {
  const geo = document.paths['/api/v1/geocoding/search'].get.parameters;
  expect(geo).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'language',
        required: true,
        schema: { enum: ['hu', 'en'], type: 'string' },
      }),
      expect.objectContaining({
        name: 'limit',
        required: false,
        schema: { type: 'integer', minimum: 1, maximum: 10, default: 10 },
      }),
    ]),
  );
  const reverse = document.paths['/api/v1/geocoding/reverse'].get.parameters;
  expect(reverse).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'latitude',
        required: true,
        schema: { type: 'number', minimum: -90, maximum: 90, example: 47.5 },
      }),
      expect.objectContaining({
        name: 'longitude',
        required: true,
        schema: { type: 'number', minimum: -180, maximum: 180, example: 19.04 },
      }),
    ]),
  );
  const lookup = document.paths['/api/v1/geocoding/locations/{id}'].get.parameters;
  expect(lookup).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'id',
        in: 'path',
        required: true,
        schema: expect.objectContaining({ type: 'integer', minimum: 1 }),
      }),
      expect.objectContaining({
        name: 'language',
        required: true,
        schema: { enum: ['hu', 'en'], type: 'string' },
      }),
    ]),
  );
  expect(document.components.schemas.GeocodingLocationModel.properties).toMatchObject({
    id: { type: 'number' },
    country: { type: 'string', nullable: true },
    countryCode: { type: 'string', nullable: true },
  });

  const namedays = document.paths['/api/v1/calendar/namedays'].get.responses['200'].content;
  expect(namedays).toMatchObject({
    'application/json': {
      schema: { oneOf: expect.any(Array) },
      examples: { supported: expect.any(Object), unsupported: expect.any(Object) },
    },
  });
  expect(document.paths['/api/v1/calendar/holidays'].get.responses['200'].content).toMatchObject({
    'application/json': {
      examples: {
        available: expect.any(Object),
        unsupported: expect.any(Object),
        unavailable: expect.any(Object),
      },
    },
  });
  expect(document.paths['/api/v1/calendar/day'].get.responses['200'].content).toBeDefined();
}

function assertNewsSchemas(document: GatewayOpenApiDocument): void {
  const response = document.components.schemas.NewsResponseModel;
  const catalog = document.paths['/api/v1/news/sources'].get;
  const articles = document.paths['/api/v1/news/articles'].get;

  expect(document.components.schemas.NewsSourceModel.properties?.region).toMatchObject({
    type: 'string',
    enum: ['domestic', 'european', 'global'],
  });
  expect(document.components.schemas.UnavailableNewsSourceModel.properties?.reason).toMatchObject({
    type: 'string',
    enum: ['timeout', 'provider_error', 'invalid_data', 'capacity'],
  });

  expect(catalog.responses['200'].content).toMatchObject({
    'application/json': {
      example: {
        sources: [expect.objectContaining({ id: 'dw-en', region: 'european' })],
      },
    },
  });
  expect(response.required).toEqual(['articles', 'sources']);
  expect(response.properties?.articles.maxItems).toBe(100);
  expect(response.properties?.sources.maxItems).toBe(10);
  expect(response.properties?.sources.items?.discriminator).toEqual({
    propertyName: 'status',
    mapping: {
      available: '#/components/schemas/AvailableNewsSourceModel',
      unavailable: '#/components/schemas/UnavailableNewsSourceModel',
    },
  });
  expect(articles.parameters).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: 'sources',
        in: 'query',
        required: true,
        schema: expect.objectContaining({ type: 'string', maxLength: 649 }),
      }),
    ]),
  );
  expect(articles.responses['200'].description).toContain('all selected sources are unavailable');
  expect(['400', '500', '503', '504'].every((status) => status in articles.responses)).toBe(true);
  expect(articles.responses['200'].content).toMatchObject({
    'application/json': {
      examples: {
        partial: {
          value: {
            sources: [
              {
                sourceId: 'dw-en',
                status: 'available',
                freshness: {
                  retrievedAt: '2026-01-01T10:00:00.000Z',
                  staleAt: '2026-01-01T10:00:00.000Z',
                  isStale: false,
                },
              },
              { sourceId: 'guardian-world', status: 'unavailable', reason: 'provider_error' },
            ],
          },
        },
        allUnavailable: expect.any(Object),
        emptyFeed: {
          value: {
            sources: [
              {
                sourceId: 'dw-en',
                status: 'available',
                freshness: {
                  retrievedAt: '2026-01-01T10:00:00.000Z',
                  staleAt: '2026-01-01T10:00:00.000Z',
                  isStale: false,
                },
              },
            ],
          },
        },
        emptySelection: expect.any(Object),
      },
    },
  });
  expect(articles.responses['200'].content?.['application/json']?.examples).not.toHaveProperty(
    'stale',
  );
}

it('serves complete public API documentation from the production Gateway application', async () => {
  await withCleanup(async (register) => {
    const port = await startGateway({ OPENAPI_ENABLED: 'true' }, register);
    const documentResponse = await requestGateway(port, '/api/openapi.json', {});

    expect(documentResponse.status).toBe(200);
    expect(documentResponse.headers.get('content-type')).toContain('application/json');
    const document = (await documentResponse.json()) as GatewayOpenApiDocument;
    expect(document.info).toMatchObject({
      title: 'Weather and News API',
      description:
        'Public HTTP API for weather, geocoding, calendar and news data. Private service transports are not documented.',
      version: '1.0.0',
    });
    assertPublicRouteCoverage(document);
    assertWeatherSchemas(document);
    assertGeocodingAndCalendarSchemas(document);
    assertNewsSchemas(document);
    expect(document.paths['/api/health'].get.responses).toHaveProperty('200');
    expect(Object.keys(document.paths['/api/health'].get.responses)).toEqual(['200']);
    expect(document.components.schemas.ApiErrorModel.required).toEqual([
      'statusCode',
      'code',
      'message',
      'requestId',
      'retryable',
    ]);

    const health = await requestGateway(port, '/api/health', {});
    expect(await health.json()).toEqual({ status: 'ok' });
    expect(document.components.schemas.HealthModel.properties?.status.example).toBe('ok');

    const uiResponse = await requestGateway(port, '/api/docs', {});
    expect(uiResponse.status).toBe(200);
    expect(uiResponse.headers.get('content-type')).toContain('text/html');
    expect(await uiResponse.text()).toContain('Swagger UI');
  });
}, 15000);

it('does not expose documentation routes when explicitly disabled', async () => {
  await withCleanup(async (register) => {
    const port = await startGateway({ OPENAPI_ENABLED: 'false' }, register);
    expect((await requestGateway(port, '/api/openapi.json', {})).status).toBe(404);
    expect((await requestGateway(port, '/api/docs', {})).status).toBe(404);
  });
}, 15000);
