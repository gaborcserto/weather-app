import { expect, it } from 'vitest';

import { AppController } from './app.module';

it('identifies the weather service', () => {
  expect(new AppController().ping({ requestId: 'test-id' })).toEqual({ service: 'weather' });
});
