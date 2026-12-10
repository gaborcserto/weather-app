import { Injectable } from '@nestjs/common';

import { isGregorianLeapYear, validateNamedaysRequest } from '@weather-news/contracts';

import { loadNamedayDataset, type NamedayEntry } from './namedays-data';

/** The country whose name days the dataset holds. */
export const NAMEDAY_COUNTRY_CODE = 'HU';

@Injectable()
export class NamedaysService {
  private readonly dataset = loadNamedayDataset();

  getNamedays(date: string, countryCode: string): NamedayEntry | null {
    validateNamedaysRequest({ date, countryCode });

    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    const day = Number(date.slice(8, 10));
    const leap = isGregorianLeapYear(year);

    if (countryCode !== NAMEDAY_COUNTRY_CODE) {
      return null;
    }

    let sourceDay = day;

    if (leap && month === 2) {
      if (day === 24) {
        sourceDay = 29;
      } else if (day > 24) {
        sourceDay = day - 1;
      }
    }

    const key = `${String(month).padStart(2, '0')}-${String(sourceDay).padStart(2, '0')}`;
    const entry = this.dataset[key];

    return { primary: [...entry.primary], secondary: [...entry.secondary] };
  }
}
