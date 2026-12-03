import type { NamedaysRequest } from './namedays.contracts';

export class InvalidNamedaysRequestError extends Error {}

export function isGregorianLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function validateNamedaysRequest(value: unknown): NamedaysRequest {
  const record = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const date = 'date' in record ? record.date : undefined;
  const match = typeof date === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);

  if (!match) {
    throw new InvalidNamedaysRequestError('Invalid Gregorian date');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = isGregorianLeapYear(year);
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (year < 1 || month < 1 || month > 12 || day < 1 || day > lengths[month - 1]) {
    throw new InvalidNamedaysRequestError('Invalid Gregorian date');
  }

  const countryCode = 'countryCode' in record ? record.countryCode : undefined;

  if (typeof countryCode !== 'string' || !/^[A-Z]{2}$/.test(countryCode)) {
    throw new InvalidNamedaysRequestError('Invalid country code');
  }

  return { date, countryCode };
}
