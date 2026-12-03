import { BadRequestException } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { NEVER, of, throwError } from 'rxjs';
import type { Request } from 'express';
import { WeatherController } from './weather.controller';

const request = { requestId: 'trace-1' } as Request & { requestId: string };
const location = {
  latitude: 47.5,
  longitude: 19,
  name: 'Budapest',
  country: 'Hungary',
  countryCode: 'HU',
};
const query = { ...location, latitude: '47.5', longitude: '19' };

describe('WeatherController', () => {
  it.each([
    ['NO_DATA', 404],
    ['PROVIDER_UNAVAILABLE', 503],
    ['PROVIDER_TIMEOUT', 504],
    ['PROVIDER_INVALID_RESPONSE', 502],
    ['INTERNAL_ERROR', 500],
  ])('maps normalized %s to HTTP %i', async (code, status) => {
    const send = jest.fn().mockReturnValue(throwError(() => ({ code })));
    const controller = new WeatherController({ send } as unknown as ClientProxy);

    await expect(controller.forecast(query, request)).rejects.toMatchObject({
      status,
      response: { code },
    });
  });

  it.each(['UNKNOWN', 'SERVICE_TIMEOUT', 'constructor', '__proto__'])(
    'does not trust downstream error code %s',
    async (code) => {
      const send = jest.fn().mockReturnValue(throwError(() => ({ code })));
      const controller = new WeatherController({ send } as unknown as ClientProxy);

      await expect(controller.forecast(query, request)).rejects.toMatchObject({
        status: 503,
        response: { code: 'SERVICE_UNAVAILABLE' },
      });
    },
  );

  it('validates and forwards forecast and current queries with correlation', async () => {
    const send = jest.fn().mockReturnValue(of({ result: 'ok' }));
    const controller = new WeatherController({ send } as unknown as ClientProxy);

    await expect(controller.forecast(query, request)).resolves.toEqual({ result: 'ok' });
    await controller.current(query, request);
    expect(send).toHaveBeenNthCalledWith(1, 'weather.forecast', {
      requestId: 'trace-1',
      location: { ...location, unitSystem: 'metric' },
    });
    expect(send).toHaveBeenNthCalledWith(2, 'weather.current', {
      requestId: 'trace-1',
      location: { ...location, unitSystem: 'metric' },
    });
  });

  it('rejects invalid coordinates, fields and batch sizes before TCP', () => {
    const send = jest.fn();
    const controller = new WeatherController({ send } as unknown as ClientProxy);

    expect(() => controller.forecast({ ...query, latitude: '91' }, request)).toThrow(
      BadRequestException,
    );
    expect(() => controller.current({ ...query, extra: 'x' }, request)).toThrow(
      BadRequestException,
    );
    expect(() => controller.batch({ locations: [] }, request)).toThrow(BadRequestException);
    expect(() => controller.forecast({ ...query, unitSystem: 'other' }, request)).toThrow(
      BadRequestException,
    );
    expect(() => controller.batch({ locations: Array(11).fill(location) }, request)).toThrow(
      BadRequestException,
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('forwards an imperial preference for single and batch requests', async () => {
    const send = jest.fn().mockReturnValue(of({}));
    const controller = new WeatherController({ send } as unknown as ClientProxy);
    await controller.current({ ...query, unitSystem: 'imperial' }, request);
    await controller.batch({ unitSystem: 'imperial', locations: [location] }, request);
    expect(send).toHaveBeenNthCalledWith(1, 'weather.current', {
      requestId: 'trace-1',
      location: { ...location, unitSystem: 'imperial' },
    });
    expect(send).toHaveBeenNthCalledWith(2, 'weather.current.batch', {
      requestId: 'trace-1',
      locations: [{ ...location, unitSystem: 'imperial' }],
    });
  });

  it('preserves ordered partial batch results', async () => {
    const result = {
      results: [{ status: 'available', data: { temperature: 12 } }, { status: 'unavailable' }],
    };
    const send = jest.fn().mockReturnValue(of(result));
    const controller = new WeatherController({ send } as unknown as ClientProxy);

    await expect(controller.batch({ locations: [location, location] }, request)).resolves.toEqual(
      result,
    );
    expect(send).toHaveBeenCalledWith('weather.current.batch', {
      requestId: 'trace-1',
      locations: [
        { ...location, unitSystem: 'metric' },
        { ...location, unitSystem: 'metric' },
      ],
    });
  });

  it('maps service errors and timeouts without exposing details', async () => {
    jest.useFakeTimers();

    try {
      const send = jest
        .fn()
        .mockReturnValueOnce(throwError(() => new Error('secret')))
        .mockReturnValueOnce(NEVER);
      const controller = new WeatherController({ send } as unknown as ClientProxy);

      await expect(controller.forecast(query, request)).rejects.toMatchObject({
        status: 503,
        response: { code: 'SERVICE_UNAVAILABLE' },
      });
      const timed = expect(controller.forecast(query, request)).rejects.toMatchObject({
        status: 504,
        response: { code: 'SERVICE_TIMEOUT' },
      });
      await jest.advanceTimersByTimeAsync(3000);
      await timed;
    } finally {
      jest.useRealTimers();
    }
  });
});
