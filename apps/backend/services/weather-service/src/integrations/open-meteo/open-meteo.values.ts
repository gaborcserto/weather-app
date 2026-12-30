// Shared validators and the invalid-data error for the Open-Meteo normalizers.

export class InvalidWeatherDataError extends Error {}
export function validMeasurement(
  value: unknown,
  min: number,
  max: number,
  integer = false,
): boolean {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    (!integer || Number.isInteger(value))
  );
}

export function validTimestamp(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    Number.isFinite(new Date(value * 1000).getTime())
  );
}

export function numberFrom(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
