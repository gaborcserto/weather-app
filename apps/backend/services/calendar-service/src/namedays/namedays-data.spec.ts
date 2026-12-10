import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { validateNamedayDataset, type NamedayDataset } from './namedays-data';

const dataPath = join(__dirname, 'data/namedays.hu.json');
const bytes = readFileSync(dataPath);
const parsed: unknown = JSON.parse(bytes.toString('utf8'));

describe('Hungarian nameday data', () => {
  let data: NamedayDataset;

  beforeAll(() => {
    data = validateNamedayDataset(parsed);
  });

  it('preserves the accepted reference bytes', () => {
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      'e142b570bee4c9d6d169eed3057f2c6acdcde6eaf3215e3063ac1b9e75e86dcc',
    );
  });

  it('covers each leap-year date in calendar order', () => {
    const dates = Array.from({ length: 366 }, (_, index) => {
      const date = new Date(Date.UTC(2024, 0, index + 1));

      return date.toISOString().slice(5, 10);
    });

    expect(Object.keys(data)).toEqual(dates);
  });

  it('contains normalized names without within-day duplicates or overlap', () => {
    for (const [date, entry] of Object.entries(data)) {
      for (const [collection, names] of Object.entries(entry)) {
        assert.equal(new Set(names).size, names.length, `${date} ${collection}: duplicate name`);

        for (const name of names) {
          assert(name.length > 0, `${date} ${collection}: empty name`);
          assert.equal(name.normalize('NFC'), name, `${date} ${collection}: non-NFC name ${name}`);
        }
      }

      assert.deepEqual(
        entry.primary.filter((name) => entry.secondary.includes(name)),
        [],
        `${date}: overlapping names`,
      );
    }
  });

  it('preserves representative names at February and year boundaries', () => {
    expect(data['01-01'].primary).toEqual(['Fruzsina']);
    expect(data['01-01'].secondary).toContain('Álmos');
    expect(data['02-23'].primary).toEqual(['Alfréd']);
    expect(data['02-24'].primary).toEqual(['Mátyás']);
    expect(data['02-25'].primary).toEqual(['Géza']);
    expect(data['02-26'].primary).toEqual(['Edina']);
    expect(data['02-27'].primary).toEqual(['Ákos', 'Bátor']);
    expect(data['02-28'].primary).toEqual(['Elemér']);
    expect(data['03-01'].primary).toEqual(['Albin']);
    expect(data['12-31'].primary).toEqual(['Szilveszter']);
  });

  it('has both collections empty only on February 29', () => {
    const emptyDates = Object.entries(data)
      .filter(([, entry]) => entry.primary.length === 0 && entry.secondary.length === 0)
      .map(([date]) => date);

    expect(emptyDates).toEqual(['02-29']);
  });

  it('preserves aggregate primary and secondary entry counts', () => {
    const entries = Object.values(data);
    const primaryCount = entries.reduce((sum, entry) => sum + entry.primary.length, 0);
    const secondaryCount = entries.reduce((sum, entry) => sum + entry.secondary.length, 0);

    expect(primaryCount).toBe(486);
    expect(secondaryCount).toBe(4640);
  });
});
