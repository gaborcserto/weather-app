import type { NamedaysRequest, NamedaysResponse } from './namedays.contracts';
import type { PublicHolidaysResponse } from './public-holidays.contracts';

/** Date is the selected location's Gregorian local date; countryCode is uppercase ISO alpha-2. */
export type DailyCalendarRequest = NamedaysRequest;

export interface DailyCalendarTcpRequest extends DailyCalendarRequest {
  readonly requestId: string;
}

export type DailyNamedaysSection =
  | ({ readonly status: 'available' } & Pick<
      Extract<NamedaysResponse, { supported: true }>,
      'primary' | 'secondary'
    >)
  | { readonly status: 'unsupported' }
  | { readonly status: 'unavailable'; readonly reason: 'INTERNAL_ERROR' };

export type DailyHolidaysSection =
  | Omit<Extract<PublicHolidaysResponse, { status: 'available' }>, 'date' | 'countryCode'>
  | Omit<Extract<PublicHolidaysResponse, { status: 'unsupported' }>, 'date' | 'countryCode'>
  | Omit<Extract<PublicHolidaysResponse, { status: 'unavailable' }>, 'date' | 'countryCode'>;

/** Both sections are returned independently, even when neither is available. */
export interface DailyCalendarResponse extends DailyCalendarRequest {
  readonly namedays: DailyNamedaysSection;
  readonly holidays: DailyHolidaysSection;
}
