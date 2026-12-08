import { Injectable } from '@nestjs/common';

import {
  validateDailyCalendarRequest,
  type DailyCalendarResponse,
  type DailyHolidaysSection,
  type DailyNamedaysSection,
} from '@weather-news/contracts';

import { HolidaysService } from '../holidays/holidays.service';
import { NamedaysService } from '../namedays/namedays.service';

@Injectable()
export class DailyCalendarService {
  constructor(
    private readonly namedays: NamedaysService,
    private readonly holidays: HolidaysService,
  ) {}

  async lookup(input: unknown): Promise<DailyCalendarResponse> {
    const request = validateDailyCalendarRequest(input);

    const [namesResult, holidaysResult] = await Promise.allSettled([
      Promise.resolve().then(() => this.namedays.getNamedays(request.date, request.countryCode)),
      Promise.resolve().then(() => this.holidays.lookup(request)),
    ]);

    let namedays: DailyNamedaysSection;

    if (namesResult.status === 'rejected') {
      namedays = { status: 'unavailable', reason: 'INTERNAL_ERROR' };
    } else if (namesResult.value === null) {
      namedays = { status: 'unsupported' };
    } else {
      namedays = { status: 'available', ...namesResult.value };
    }

    let holidays: DailyHolidaysSection;

    if (holidaysResult.status === 'rejected') {
      holidays = { status: 'unavailable', reason: 'INTERNAL_ERROR' };
    } else {
      const result = holidaysResult.value;
      if (result.status === 'available') {
        holidays = { status: 'available', holidays: result.holidays, freshness: result.freshness };
      } else if (result.status === 'unavailable') {
        holidays = { status: 'unavailable', reason: result.reason };
      } else {
        holidays = { status: 'unsupported' };
      }
    }

    return { ...request, namedays, holidays };
  }
}
