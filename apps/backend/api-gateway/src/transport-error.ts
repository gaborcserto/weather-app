import { GatewayTimeoutException, ServiceUnavailableException } from '@nestjs/common';
import { TimeoutError } from 'rxjs';

export function transportError(
  error: unknown,
): GatewayTimeoutException | ServiceUnavailableException {
  return error instanceof TimeoutError
    ? new GatewayTimeoutException()
    : new ServiceUnavailableException();
}
