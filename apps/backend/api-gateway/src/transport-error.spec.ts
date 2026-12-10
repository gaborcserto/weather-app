import { GatewayTimeoutException, ServiceUnavailableException } from '@nestjs/common';
import { NO_MESSAGE_HANDLER } from '@nestjs/microservices/constants';
import { EMPTY, firstValueFrom, NEVER, timeout } from 'rxjs';
import { beforeAll, describe, expect, it } from 'vitest';

import { isTransportFailureCause, transportError, transportFailureCause } from './transport-error';

let deadlineError: unknown;
let emptyReplyError: unknown;

function socketError(code: string): Error {
  return Object.assign(new Error('socket failure'), { code });
}

// RxJS errors are produced by its operators; constructing them directly is deprecated.
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  throw new Error('Expected a rejection');
}

beforeAll(async () => {
  deadlineError = await rejectionOf(firstValueFrom(NEVER.pipe(timeout(1))));
  emptyReplyError = await rejectionOf(firstValueFrom(EMPTY));
});

describe('transportFailureCause', () => {
  it('classifies a TCP deadline and an empty reply from their operators', () => {
    expect(transportFailureCause(deadlineError)).toBe('timeout');
    expect(transportFailureCause(emptyReplyError)).toBe('unknown');
  });

  it.each([
    ['a pattern the running service does not handle', NO_MESSAGE_HANDLER, 'no-handler'],
    ['a refused connection', socketError('ECONNREFUSED'), 'connection'],
    ['a reset connection', socketError('ECONNRESET'), 'connection'],
    ['an error object reported by the service', { status: 'error', message: 'x' }, 'remote-error'],
    ['other remote text', 'unexpected', 'unknown'],
    ['an error without a socket code', new Error('Invalid service response'), 'unknown'],
  ])('classifies %s', (_scenario, error, cause) => {
    expect(transportFailureCause(error)).toBe(cause);
  });

  it('recognizes only its fixed categories', () => {
    expect(isTransportFailureCause('no-handler')).toBe(true);
    expect(isTransportFailureCause(NO_MESSAGE_HANDLER)).toBe(false);
    expect(isTransportFailureCause(undefined)).toBe(false);
  });
});

describe('transportError', () => {
  it('keeps the public status and records the diagnostic cause', () => {
    const unavailable = transportError(NO_MESSAGE_HANDLER);
    const timedOut = transportError(deadlineError);

    expect(unavailable).toBeInstanceOf(ServiceUnavailableException);
    expect(unavailable.cause).toBe('no-handler');
    expect(timedOut).toBeInstanceOf(GatewayTimeoutException);
    expect(timedOut.cause).toBe('timeout');
  });
});
