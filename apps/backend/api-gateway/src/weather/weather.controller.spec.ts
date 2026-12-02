import {
  BadRequestException,
  GatewayTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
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
  it('validates and forwards forecast and current queries with correlation', async () => {
    const send = jest.fn().mockReturnValue(of({ result: 'ok' }));
    const controller = new WeatherController({ send } as unknown as ClientProxy);
    await expect(controller.forecast(query, request)).resolves.toEqual({ result: 'ok' });
    await controller.current(query, request);
    expect(send).toHaveBeenNthCalledWith(1, 'weather.forecast', { requestId: 'trace-1', location });
    expect(send).toHaveBeenNthCalledWith(2, 'weather.current', { requestId: 'trace-1', location });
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
    expect(() => controller.batch({ locations: Array(11).fill(location) }, request)).toThrow(
      BadRequestException,
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('preserves ordered partial batch results', async () => {
    const result = {
      results: [{ status: 'available', data: { temperatureC: 12 } }, { status: 'unavailable' }],
    };
    const send = jest.fn().mockReturnValue(of(result));
    const controller = new WeatherController({ send } as unknown as ClientProxy);
    await expect(controller.batch({ locations: [location, location] }, request)).resolves.toEqual(
      result,
    );
    expect(send).toHaveBeenCalledWith('weather.current.batch', {
      requestId: 'trace-1',
      locations: [location, location],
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
      await expect(controller.forecast(query, request)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      const timed = expect(controller.forecast(query, request)).rejects.toBeInstanceOf(
        GatewayTimeoutException,
      );
      await jest.advanceTimersByTimeAsync(3000);
      await timed;
    } finally {
      jest.useRealTimers();
    }
  });
});
