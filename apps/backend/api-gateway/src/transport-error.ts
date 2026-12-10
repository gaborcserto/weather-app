import { GatewayTimeoutException, ServiceUnavailableException } from '@nestjs/common';
import { NO_MESSAGE_HANDLER } from '@nestjs/microservices/constants';
import { TimeoutError } from 'rxjs';

/** A fixed diagnostic category for a failed TCP request; never carries remote text. */
export type TransportFailureCause =
  | 'timeout'
  | 'no-handler'
  | 'connection'
  | 'remote-error'
  | 'unknown';

const transportFailureCauses: readonly TransportFailureCause[] = [
  'timeout',
  'no-handler',
  'connection',
  'remote-error',
  'unknown',
];

export function isTransportFailureCause(value: unknown): value is TransportFailureCause {
  return transportFailureCauses.some((cause) => cause === value);
}

/**
 * Distinguishes a missing message handler (the service runs a build without the pattern) and
 * socket errors from failures the remote service reported itself.
 */
export function transportFailureCause(error: unknown): TransportFailureCause {
  if (error instanceof TimeoutError) {
    return 'timeout';
  }

  if (error === NO_MESSAGE_HANDLER) {
    return 'no-handler';
  }

  // Socket errors carry a system code; other local errors include empty or invalid replies.
  if (error instanceof Error) {
    return 'code' in error && typeof error.code === 'string' ? 'connection' : 'unknown';
  }

  if (error !== null && typeof error === 'object') {
    return 'remote-error';
  }

  return 'unknown';
}

export function transportError(
  error: unknown,
): GatewayTimeoutException | ServiceUnavailableException {
  const options = { cause: transportFailureCause(error) };

  return error instanceof TimeoutError
    ? new GatewayTimeoutException(undefined, options)
    : new ServiceUnavailableException(undefined, options);
}
