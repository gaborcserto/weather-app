import { expect, it } from 'vitest';

import { AppController } from './app.module';

it('identifies the news service', () => {
  expect(new AppController().ping({ requestId: 'test-id' })).toEqual({ service: 'news' });
});
