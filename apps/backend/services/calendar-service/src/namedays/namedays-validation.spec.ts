import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { validateNamedayDataset } from './namedays-data';

const fixtureBytes = readFileSync(join(__dirname, 'data/namedays.hu.json'), 'utf8');

function fixture(): Record<string, unknown> {
  return JSON.parse(fixtureBytes);
}

describe('nameday dataset validation', () => {
  it.each([[null], [[]], ['invalid'], [42]])('rejects invalid root %j', (input) => {
    expect(() => validateNamedayDataset(input)).toThrow('Nameday dataset must be an object');
  });

  it('rejects a missing date', () => {
    const data = fixture();
    delete data['01-01'];

    expect(() => validateNamedayDataset(data)).toThrow(
      'Nameday dataset dates must cover the calendar in order',
    );
  });

  it('rejects an unexpected date', () => {
    const data = fixture();
    data['02-30'] = { primary: [], secondary: [] };

    expect(() => validateNamedayDataset(data)).toThrow(
      'Nameday dataset dates must cover the calendar in order',
    );
  });

  it.each([
    ['null entry', null, 'Invalid nameday entry'],
    ['array entry', [], 'Invalid nameday entry'],
    ['missing collections', {}, 'Invalid nameday entry'],
    ['extra field', { primary: [], secondary: [], extra: [] }, 'Invalid nameday entry'],
    ['non-array collection', { primary: 'name', secondary: [] }, 'Invalid nameday names'],
    ['non-string name', { primary: [3], secondary: [] }, 'Invalid nameday names'],
    ['empty name', { primary: [''], secondary: [] }, 'Invalid nameday names'],
    ['non-NFC name', { primary: ['A\u0301'], secondary: [] }, 'Invalid nameday names'],
    ['duplicate name', { primary: ['Anna', 'Anna'], secondary: [] }, 'Duplicate nameday'],
    ['overlapping names', { primary: ['Anna'], secondary: ['Anna'] }, 'Duplicate nameday'],
    ['empty ordinary day', { primary: [], secondary: [] }, 'Unexpected empty nameday entry'],
  ])('rejects %s', (_description, entry, reason) => {
    const data = fixture();
    data['01-01'] = entry;

    expect(() => validateNamedayDataset(data)).toThrow(`${reason}: 01-01`);
  });

  it('rejects names on the reserved empty leap-day entry', () => {
    const data = fixture();
    data['02-29'] = { primary: ['Anna'], secondary: [] };

    expect(() => validateNamedayDataset(data)).toThrow('Unexpected empty nameday entry: 02-29');
  });
});
