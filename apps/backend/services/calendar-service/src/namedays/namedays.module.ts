import { Module } from '@nestjs/common';

import { NamedaysController } from './namedays.controller';
import { NamedaysService } from './namedays.service';

@Module({
  controllers: [NamedaysController],
  providers: [NamedaysService],
  exports: [NamedaysService],
})
export class NamedaysModule {}
