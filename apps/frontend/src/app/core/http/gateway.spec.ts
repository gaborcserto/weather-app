import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, NEVER, timeout } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ApiFailure, toApiFailure } from './api-failure';
import { InvalidResponseError, number, record } from './decode';
import { Gateway, provideGateway } from './gateway';

function setup(): { gateway: Gateway; http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideGateway(), provideHttpClientTesting()] });

  return { gateway: TestBed.inject(Gateway), http: TestBed.inject(HttpTestingController) };
}

const decodeValue = (value: unknown, path: string): number =>
  number(record(value, path)['value'], `${path}.value`);

function httpError(status: number, error: unknown = null): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error,
    headers: new HttpHeaders({ 'x-request-id': 'hdr' }),
  });
}

describe('Gateway client', () => {
  it('requests the same-origin API with a correlation identifier and decodes the body', async () => {
    const { gateway, http } = setup();
    const result = firstValueFrom(
      gateway.get('/v1/sample', { q: 'Budapest', limit: 5 }, decodeValue),
    );
    const request = http.expectOne((candidate) => candidate.url === '/api/v1/sample');

    expect(request.request.params.get('q')).toBe('Budapest');
    expect(request.request.params.get('limit')).toBe('5');
    expect(request.request.headers.get('x-request-id')).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    request.flush({ value: 3 });

    await expect(result).resolves.toBe(3);
    http.verify();
  });

  it('rejects a malformed body as an invalid response', async () => {
    const { gateway, http } = setup();
    const result = firstValueFrom(gateway.post('/v1/sample', {}, decodeValue));
    http.expectOne('/api/v1/sample').flush({ value: 'three' });

    await expect(result).rejects.toMatchObject({ kind: 'invalid-response', retryable: true });
  });

  it('maps an error envelope without exposing its message', async () => {
    const { gateway, http } = setup();
    const result = firstValueFrom(gateway.get('/v1/sample', {}, decodeValue));
    http.expectOne('/api/v1/sample').flush(
      {
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'internal',
        requestId: 'r-1',
        retryable: true,
      },
      { status: 503, statusText: 'Service Unavailable' },
    );
    const failure = await result.catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiFailure);
    expect(failure).toMatchObject({ kind: 'unavailable', retryable: true, requestId: 'r-1' });
    expect((failure as ApiFailure).message).not.toContain('internal');
  });
});

describe('toApiFailure', () => {
  it.each([
    [400, 'invalid-request', false],
    [404, 'not-found', false],
    [500, 'server', true],
    [502, 'unavailable', true],
    [503, 'unavailable', true],
    [504, 'timeout', true],
  ] as const)('maps HTTP %i to %s', (status, kind, retryable) => {
    expect(toApiFailure(httpError(status), true)).toMatchObject({
      kind,
      retryable,
      requestId: 'hdr',
    });
  });

  it('prefers the envelope retryable flag over the status default', () => {
    const envelope = { retryable: false, requestId: 'env' };

    expect(toApiFailure(httpError(503, envelope), true)).toMatchObject({
      retryable: false,
      requestId: 'env',
    });
  });

  it('distinguishes offline from an unreachable Gateway', () => {
    expect(toApiFailure(httpError(0), false)).toMatchObject({
      kind: 'offline',
      gatewayUnreachable: false,
    });
    expect(toApiFailure(httpError(0), true)).toMatchObject({
      kind: 'unavailable',
      gatewayUnreachable: true,
    });
  });

  it('treats a proxy failure without the Gateway envelope as an unreachable Gateway', () => {
    const envelope = { retryable: true, requestId: 'env' };

    expect(toApiFailure(httpError(502), true).gatewayUnreachable).toBe(true);
    expect(toApiFailure(httpError(504), true).gatewayUnreachable).toBe(true);
    expect(toApiFailure(httpError(503, envelope), true).gatewayUnreachable).toBe(false);
    expect(toApiFailure(httpError(500), true).gatewayUnreachable).toBe(false);
  });

  it('maps timeouts, decoding errors and unknown errors', async () => {
    const timedOut = await firstValueFrom(NEVER.pipe(timeout(1))).catch((error: unknown) => error);

    expect(toApiFailure(timedOut, true).kind).toBe('timeout');
    expect(toApiFailure(new InvalidResponseError('response'), true).kind).toBe('invalid-response');
    expect(toApiFailure(new Error('boom'), true).kind).toBe('server');
  });
});
