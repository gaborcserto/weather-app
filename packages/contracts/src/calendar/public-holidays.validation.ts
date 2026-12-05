import { InvalidNamedaysRequestError, validateNamedaysRequest } from './namedays.validation';
import type { PublicHolidaysRequest } from './public-holidays.contracts';

export class InvalidPublicHolidaysRequestError extends Error {}

export function validatePublicHolidaysRequest(value: unknown): PublicHolidaysRequest {
  try {
    return validateNamedaysRequest(value);
  } catch (error) {
    if (error instanceof InvalidNamedaysRequestError) {
      throw new InvalidPublicHolidaysRequestError(error.message);
    }

    throw error;
  }
}
