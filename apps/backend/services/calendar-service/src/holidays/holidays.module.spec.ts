import { NestFactory } from '@nestjs/core';
import { expect, it, vi } from 'vitest';

import { AppModule } from '../app.module';
import { NamedaysService } from '../namedays/namedays.service';
import {
  HOLIDAYS_PROVIDER,
  HolidaysProviderFailure,
  type HolidaysProvider,
} from './holidays.provider';
import { HolidaysService } from './holidays.service';

it('keeps Namedays available when the Holidays provider fails', async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    const provider = app.get<HolidaysProvider>(HOLIDAYS_PROVIDER);
    const failure = vi
      .spyOn(provider, 'lookup')
      .mockRejectedValue(new HolidaysProviderFailure('PROVIDER_UNAVAILABLE'));

    const result = await app.get(HolidaysService).lookup({ date: '2024-01-01', countryCode: 'HU' });

    expect(result).toMatchObject({ status: 'unavailable', reason: 'PROVIDER_UNAVAILABLE' });
    expect(app.get(NamedaysService).getNamedays('2024-01-01', 'HU')).not.toBeNull();
    expect(failure).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
    vi.restoreAllMocks();
  }
});
