import { expect, it } from 'vitest';

import { validatedAddress } from './news-feed.client';

it('rejects prohibited and mixed DNS answers before selecting an address', () => {
  expect(() => validatedAddress([{ address: '127.0.0.1', family: 4 }])).toThrow(
    'INVALID_DESTINATION',
  );
  expect(() =>
    validatedAddress([
      { address: '8.8.8.8', family: 4 },
      { address: '127.0.0.1', family: 4 },
    ]),
  ).toThrow('INVALID_DESTINATION');
  expect(validatedAddress([{ address: '8.8.8.8', family: 4 }])).toEqual({
    address: '8.8.8.8',
    family: 4,
  });
});
