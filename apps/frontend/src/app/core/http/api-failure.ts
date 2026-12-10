import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

import { InvalidResponseError } from './decode';

/**
 * Presentation-oriented failure categories. Components choose localized copy from the kind and
 * never show Gateway messages, which are English diagnostics.
 */
export type ApiFailureKind =
  | 'offline'
  | 'timeout'
  | 'invalid-request'
  | 'not-found'
  | 'unavailable'
  | 'server'
  | 'invalid-response';

export class ApiFailure extends Error {
  constructor(
    readonly kind: ApiFailureKind,
    readonly retryable: boolean,
    /** Correlation identifier from the Gateway envelope, for support diagnostics only. */
    readonly requestId: string | null = null,
  ) {
    super(`Gateway request failed: ${kind}`);
    this.name = 'ApiFailure';
  }
}

/** Maps any error raised by a Gateway request to an {@link ApiFailure}. */
export function toApiFailure(error: unknown, online: boolean): ApiFailure {
  if (error instanceof ApiFailure) {
    return error;
  }

  if (error instanceof TimeoutError) {
    return new ApiFailure('timeout', true);
  }

  if (error instanceof InvalidResponseError) {
    return new ApiFailure('invalid-response', true);
  }

  if (!(error instanceof HttpErrorResponse)) {
    return new ApiFailure('server', true);
  }

  if (error.status === 0) {
    return new ApiFailure(online ? 'unavailable' : 'offline', true);
  }

  const envelope = readEnvelope(error.error);
  const retryable = envelope?.retryable ?? error.status >= 500;
  const requestId = envelope?.requestId ?? error.headers.get('x-request-id');

  return new ApiFailure(kindForStatus(error.status), retryable, requestId);
}

function kindForStatus(status: number): ApiFailureKind {
  if (status === 404) {
    return 'not-found';
  }

  if (status === 504) {
    return 'timeout';
  }

  if (status === 502 || status === 503) {
    return 'unavailable';
  }

  return status >= 400 && status < 500 ? 'invalid-request' : 'server';
}

function readEnvelope(body: unknown): { retryable: boolean; requestId: string } | null {
  if (typeof body !== 'object' || body === null) {
    return null;
  }

  const { retryable, requestId } = body as Record<string, unknown>;

  return typeof retryable === 'boolean' && typeof requestId === 'string'
    ? { retryable, requestId }
    : null;
}
