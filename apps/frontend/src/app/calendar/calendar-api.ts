import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type {
  DailyCalendarResponse,
  DailyHolidaysSection,
  DailyNamedaysSection,
  NationalPublicHoliday,
  PublicHolidaysUnavailableReason,
} from '@weather-news/contracts';

import {
  array,
  Decoder,
  field,
  InvalidResponseError,
  nullable,
  oneOf,
  record,
  string,
} from '../core/http/decode';
import { freshness } from '../core/http/freshness';
import { Gateway } from '../core/http/gateway';

/** Bounds on untrusted list sizes; real days carry only a handful of names and holidays. */
const NAMES_LIMIT = 50;
const HOLIDAYS_LIMIT = 20;

const HOLIDAY_UNAVAILABLE_REASONS = [
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_TIMEOUT',
  'PROVIDER_INVALID_RESPONSE',
  'INTERNAL_ERROR',
] as const satisfies readonly PublicHolidaysUnavailableReason[];

function namedays(value: unknown, path: string): DailyNamedaysSection {
  const section = record(value, path);

  switch (section['status']) {
    case 'available':
      return {
        status: 'available',
        primary: field(section, 'primary', array(string, NAMES_LIMIT), path),
        secondary: field(section, 'secondary', array(string, NAMES_LIMIT), path),
      };
    case 'unsupported':
      return { status: 'unsupported' };
    case 'unavailable':
      return { status: 'unavailable', reason: 'INTERNAL_ERROR' };
    default:
      throw new InvalidResponseError(`${path}.status`);
  }
}

function holiday(value: unknown, path: string): NationalPublicHoliday {
  const item = record(value, path);

  return {
    localName: field(item, 'localName', nullable(string), path),
    englishName: field(item, 'englishName', nullable(string), path),
  };
}

function holidays(value: unknown, path: string): DailyHolidaysSection {
  const section = record(value, path);

  switch (section['status']) {
    case 'available':
      return {
        status: 'available',
        holidays: field(section, 'holidays', array(holiday, HOLIDAYS_LIMIT), path),
        freshness: field(section, 'freshness', freshness, path),
      };
    case 'unsupported':
      return { status: 'unsupported' };
    case 'unavailable':
      return {
        status: 'unavailable',
        reason: field(section, 'reason', oneOf(HOLIDAY_UNAVAILABLE_REASONS), path),
      };
    default:
      throw new InvalidResponseError(`${path}.status`);
  }
}

export const decodeDailyCalendar: Decoder<DailyCalendarResponse> = (value, path) => {
  const response = record(value, path);

  return {
    date: field(response, 'date', string, path),
    countryCode: field(response, 'countryCode', string, path),
    namedays: field(response, 'namedays', namedays, path),
    holidays: field(response, 'holidays', holidays, path),
  };
};

@Injectable({ providedIn: 'root' })
export class CalendarApi {
  private readonly gateway = inject(Gateway);

  /** Name days and national holidays for a location's local date (YYYY-MM-DD) and country. */
  day(date: string, countryCode: string): Observable<DailyCalendarResponse> {
    return this.gateway.get('/v1/calendar/day', { date, countryCode }, decodeDailyCalendar);
  }
}
