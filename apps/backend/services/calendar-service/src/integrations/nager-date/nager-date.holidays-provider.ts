import { Injectable } from '@nestjs/common';

import { providerJsonRequest, ProviderTransportError } from '@weather-news/backend-common';
import { validatePublicHolidaysRequest } from '@weather-news/contracts';

import {
  HolidaysProviderFailure,
  type AnnualHoliday,
  type HolidaysLookupResult,
  type HolidaysProvider,
} from '../../holidays/holidays.provider';

// Leave time for the response to cross the default three-second TCP deadline.
const TIMEOUT_MS = 2500;
const MAX_RESPONSE_BYTES = 512 * 1024;

const HOLIDAY_TYPES = new Set([
  'Public',
  'Bank',
  'School',
  'Authorities',
  'Optional',
  'Observance',
]);

@Injectable()
export class NagerDateHolidaysProvider implements HolidaysProvider {
  async lookup(countryCode: string, year: string): Promise<HolidaysLookupResult> {
    const request = validatePublicHolidaysRequest({ date: `${year}-01-01`, countryCode });

    const url = new URL(`https://nagerholidays.com/api/v4/Holidays/${request.countryCode}/${year}`);

    try {
      const payload = await providerJsonRequest(url, TIMEOUT_MS, undefined, {
        maxBytes: MAX_RESPONSE_BYTES,
      });

      return { supported: true, holidays: normalizeHolidays(payload, request) };
    } catch (error) {
      if (error instanceof ProviderTransportError) {
        const reason =
          error.code === 'TIMEOUT'
            ? 'PROVIDER_TIMEOUT'
            : error.code === 'INVALID_RESPONSE'
              ? 'PROVIDER_INVALID_RESPONSE'
              : 'PROVIDER_UNAVAILABLE';
        throw new HolidaysProviderFailure(reason);
      }

      throw error;
    }
  }
}

function normalizeHolidays(
  payload: unknown,
  request: { date: string; countryCode: string },
): AnnualHoliday[] {
  if (!Array.isArray(payload)) {
    throw new ProviderTransportError('INVALID_RESPONSE');
  }

  const holidays: AnnualHoliday[] = [];

  for (const value of payload as unknown[]) {
    if (!isRecord(value)) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    const holiday = value;
    if (
      typeof holiday.date !== 'string' ||
      typeof holiday.countryCode !== 'string' ||
      holiday.countryCode !== request.countryCode ||
      typeof holiday.name !== 'string' ||
      !holiday.name.trim() ||
      typeof holiday.nationalHoliday !== 'boolean' ||
      !Array.isArray(holiday.holidayTypes) ||
      holiday.holidayTypes.length === 0 ||
      !holiday.holidayTypes.every(
        (type: unknown) => typeof type === 'string' && HOLIDAY_TYPES.has(type),
      ) ||
      !(
        holiday.subdivisionCodes === null ||
        (Array.isArray(holiday.subdivisionCodes) &&
          holiday.subdivisionCodes.every(
            (code: unknown) =>
              typeof code === 'string' &&
              new RegExp(`^${request.countryCode}-[A-Z0-9]{1,3}$`).test(code),
          ))
      )
    ) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    try {
      validatePublicHolidaysRequest({ date: holiday.date, countryCode: holiday.countryCode });
    } catch {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    if (!holiday.date.startsWith(request.date.slice(0, 4))) {
      throw new ProviderTransportError('INVALID_RESPONSE');
    }

    if (holiday.nationalHoliday && holiday.holidayTypes.includes('Public')) {
      holidays.push({ date: holiday.date, localName: null, englishName: holiday.name });
    }
  }

  return holidays;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
