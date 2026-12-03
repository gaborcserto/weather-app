import { Module } from '@nestjs/common';
import { NamedaysService } from './namedays.service';
import { NamedaysController } from './namedays.controller';

@Module({
  controllers: [NamedaysController],
  providers: [NamedaysService],
  exports: [NamedaysService],
})
export class NamedaysModule {}
