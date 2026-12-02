import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { of } from 'rxjs';
import { WeatherController } from './weather.controller';

const send = jest
  .fn()
  .mockReturnValue(of({ current: null, currentStatus: 'unavailable', daily: [] }));
@Module({
  controllers: [WeatherController],
  providers: [{ provide: 'WEATHER', useValue: { send } }],
})
class TestModule {}

describe('weather HTTP routes', () => {
  it('accepts valid queries and rejects invalid input before sending TCP', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    try {
      await app.listen(0, '127.0.0.1');
      const address = app.getHttpServer().address();
      if (!address || typeof address === 'string') {
        throw new Error('Missing server address');
      }
      const url = `http://127.0.0.1:${address.port}/api/v1/weather`;
      const valid = await fetch(
        `${url}?latitude=47.5&longitude=19&name=Budapest&country=Hungary&countryCode=HU`,
        { signal: AbortSignal.timeout(3000) },
      );
      expect(valid.status).toBe(200);
      expect(await valid.json()).toMatchObject({ current: null, currentStatus: 'unavailable' });
      const invalid = await fetch(
        `${url}?latitude=91&longitude=19&name=Budapest&country=Hungary&countryCode=HU`,
        { signal: AbortSignal.timeout(3000) },
      );
      expect(invalid.status).toBe(400);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      app.getHttpServer().closeAllConnections();
      await app.close();
    }
  }, 20000);
});
