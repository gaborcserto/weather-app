import { Injectable } from '@nestjs/common';

import {
  validateDailyCalendarRequest,
  type DailyCalendarResponse,
  type DailyHolidaysSection,
  type DailyNamedaysSection,
} from '@weather-news/contracts';

import { HolidaysService } from '../holidays/holidays.service';
import { NAMEDAY_COUNTRY_CODE, NamedaysService } from '../namedays/namedays.service';

@Injectable()
export class DailyCalendarService {
  constructor(
    private readonly namedays: NamedaysService,
    private readonly holidays: HolidaysService,
  ) {}

  /**
   * The day's calendar for the selected location's local date. Hungarian name days are shown for
   * every location, so they are looked up for the date alone; only public holidays follow the
   * location's country.
   */
  async lookup(input: unknown): Promise<DailyCalendarResponse> {
    const request = validateDailyCalendarRequest(input);

    const [namesResult, holidaysResult] = await Promise.allSettled([
      Promise.resolve().then(() => this.namedays.getNamedays(request.date, NAMEDAY_COUNTRY_CODE)),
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
