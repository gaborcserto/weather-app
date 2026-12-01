import { AppController } from './app.module';

it('identifies the geocoding service', () => {
  expect(new AppController().ping({ requestId: 'test-id' })).toEqual({ service: 'geocoding' });
});
