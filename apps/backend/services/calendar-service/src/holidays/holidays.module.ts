import { Module } from '@nestjs/common';
import { NagerDateHolidaysProvider } from '../integrations/nager-date/nager-date.holidays-provider';
import { HOLIDAYS_PROVIDER } from './holidays.provider';
import { HolidaysController } from './holidays.controller';
import { HolidaysService } from './holidays.service';

@Module({
  controllers: [HolidaysController],
  providers: [
    HolidaysService,
    NagerDateHolidaysProvider,
    { provide: HOLIDAYS_PROVIDER, useExisting: NagerDateHolidaysProvider },
  ],
  exports: [HolidaysService],
})
export class HolidaysModule {}
