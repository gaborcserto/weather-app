import { InvalidNamedaysRequestError, validateNamedaysRequest } from './namedays.validation';
import type { DailyCalendarRequest } from './daily-calendar.contracts';

export class InvalidDailyCalendarRequestError extends Error {}

export function validateDailyCalendarRequest(value: unknown): DailyCalendarRequest {
  try {
    return validateNamedaysRequest(value);
  } catch (error) {
    if (error instanceof InvalidNamedaysRequestError) {
      throw new InvalidDailyCalendarRequestError(error.message);
    }

    throw error;
  }
}
