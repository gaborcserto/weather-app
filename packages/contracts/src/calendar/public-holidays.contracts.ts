import type { DataFreshness } from '../common/freshness.contracts';

/** The caller supplies the selected location's Gregorian local date and ISO 3166-1 alpha-2 country. */
export interface PublicHolidaysRequest {
  readonly date: string;
  readonly countryCode: string;
}

export interface PublicHolidaysTcpRequest extends PublicHolidaysRequest {
  readonly requestId: string;
}

/** A public holiday applying throughout the country, not solely to a subdivision. */
export interface NationalPublicHoliday {
  readonly localName: string | null;
  /** Null when an English name is unavailable; names are not translated by the application. */
  readonly englishName: string | null;
}

export type PublicHolidaysUnavailableReason =
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_INVALID_RESPONSE'
  | 'INTERNAL_ERROR';

/** Empty holidays means a successful lookup with no national public holiday on this date. */
export type PublicHolidaysResponse = PublicHolidaysRequest &
  (
    | {
        readonly status: 'available';
        readonly holidays: readonly NationalPublicHoliday[];
        readonly freshness: DataFreshness;
      }
    | { readonly status: 'unsupported' }
    | { readonly status: 'unavailable'; readonly reason: PublicHolidaysUnavailableReason }
  );
