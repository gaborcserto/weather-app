import type {
  NationalPublicHoliday,
  PublicHolidaysUnavailableReason,
} from '@weather-news/contracts';

export const HOLIDAYS_PROVIDER = Symbol('HOLIDAYS_PROVIDER');

export interface AnnualHoliday extends NationalPublicHoliday {
  readonly date: string;
}

export type HolidaysLookupResult =
  | { readonly supported: true; readonly holidays: readonly AnnualHoliday[] }
  | { readonly supported: false };

export interface HolidaysProvider {
  lookup(countryCode: string, year: string): Promise<HolidaysLookupResult>;
}

export class HolidaysProviderFailure extends Error {
  constructor(readonly reason: PublicHolidaysUnavailableReason) {
    super('Holidays provider failed');
  }
}
