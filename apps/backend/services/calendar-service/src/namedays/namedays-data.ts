import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface NamedayEntry {
  readonly primary: readonly string[];
  readonly secondary: readonly string[];
}

export type NamedayDataset = Readonly<Record<string, NamedayEntry>>;

const monthLengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isValidName(name: unknown): name is string {
  return typeof name === 'string' && name.length > 0 && name.normalize('NFC') === name;
}

export function validateNamedayDataset(value: unknown): NamedayDataset {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Nameday dataset must be an object');
  }

  const entries = Object.entries(value);
  const expectedDates = monthLengths.flatMap((length, month) =>
    Array.from(
      { length },
      (_, day) => `${String(month + 1).padStart(2, '0')}-${String(day + 1).padStart(2, '0')}`,
    ),
  );
  const keys = entries.map(([key]) => key);

  if (
    keys.length !== expectedDates.length ||
    keys.some((key, index) => key !== expectedDates[index])
  ) {
    throw new Error('Nameday dataset dates must cover the calendar in order');
  }

  const dataset: Record<string, NamedayEntry> = {};

  for (const [date, entry] of entries) {
    if (
      entry === null ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      Object.keys(entry).length !== 2 ||
      !('primary' in entry) ||
      !('secondary' in entry)
    ) {
      throw new Error(`Invalid nameday entry: ${date}`);
    }

    const { primary, secondary } = entry;

    if (
      !Array.isArray(primary) ||
      !Array.isArray(secondary) ||
      !primary.every(isValidName) ||
      !secondary.every(isValidName)
    ) {
      throw new Error(`Invalid nameday names: ${date}`);
    }

    if (
      new Set(primary).size !== primary.length ||
      new Set(secondary).size !== secondary.length ||
      primary.some((name) => secondary.includes(name))
    ) {
      throw new Error(`Duplicate nameday: ${date}`);
    }

    if ((date === '02-29') !== (primary.length === 0 && secondary.length === 0)) {
      throw new Error(`Unexpected empty nameday entry: ${date}`);
    }

    dataset[date] = { primary: [...primary], secondary: [...secondary] };
  }

  return dataset;
}

export function loadNamedayDataset(): NamedayDataset {
  const contents = readFileSync(join(__dirname, 'data', 'namedays.hu.json'), 'utf8');
  const parsed: unknown = JSON.parse(contents);

  return validateNamedayDataset(parsed);
}
