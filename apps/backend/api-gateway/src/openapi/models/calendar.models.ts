import { ApiProperty } from '@nestjs/swagger';

import { FreshnessModel } from './common.models';

export class NamedaysResponseModel {
  @ApiProperty({ format: 'date', example: '2026-12-08' }) date!: string;
  @ApiProperty({ example: 'HU' }) countryCode!: string;
  @ApiProperty({ type: Boolean, enum: [true] }) supported!: true;
  @ApiProperty({ type: String, isArray: true }) primary!: string[];
  @ApiProperty({ type: String, isArray: true }) secondary!: string[];
}

export class UnsupportedNamedaysResponseModel {
  @ApiProperty({ format: 'date', example: '2026-12-08' }) date!: string;
  @ApiProperty({ example: 'HU' }) countryCode!: string;
  @ApiProperty({ type: Boolean, enum: [false] }) supported!: false;
}

export class HolidayNameModel {
  @ApiProperty({ type: String, nullable: true }) localName!: string | null;
  @ApiProperty({ type: String, nullable: true }) englishName!: string | null;
}

export class AvailableHolidaysModel {
  @ApiProperty({ format: 'date' }) date!: string;
  @ApiProperty({ example: 'HU' }) countryCode!: string;
  @ApiProperty({ enum: ['available'] }) status!: 'available';
  @ApiProperty({ type: () => HolidayNameModel, isArray: true }) holidays!: HolidayNameModel[];
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class UnsupportedHolidaysModel {
  @ApiProperty({ format: 'date' }) date!: string;
  @ApiProperty({ example: 'HU' }) countryCode!: string;
  @ApiProperty({ enum: ['unsupported'] }) status!: 'unsupported';
}

export class UnavailableHolidaysModel {
  @ApiProperty({ format: 'date' }) date!: string;
  @ApiProperty({ example: 'HU' }) countryCode!: string;
  @ApiProperty({ enum: ['unavailable'] }) status!: 'unavailable';
  @ApiProperty({
    enum: [
      'PROVIDER_UNAVAILABLE',
      'PROVIDER_TIMEOUT',
      'PROVIDER_INVALID_RESPONSE',
      'INTERNAL_ERROR',
    ],
  })
  reason!: string;
}

export class AvailableNamedaysSectionModel {
  @ApiProperty({ enum: ['available'] }) status!: 'available';
  @ApiProperty({ type: String, isArray: true }) primary!: string[];
  @ApiProperty({ type: String, isArray: true }) secondary!: string[];
}

export class DailyUnsupportedModel {
  @ApiProperty({ enum: ['unsupported'] }) status!: 'unsupported';
}

export class DailyUnavailableModel {
  @ApiProperty({ enum: ['unavailable'] }) status!: 'unavailable';
  @ApiProperty({ enum: ['INTERNAL_ERROR'] }) reason!: string;
}

export class AvailableDailyHolidaysModel {
  @ApiProperty({ enum: ['available'] }) status!: 'available';
  @ApiProperty({ type: () => HolidayNameModel, isArray: true }) holidays!: HolidayNameModel[];
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class DailyCalendarResponseModel {
  @ApiProperty({ format: 'date' }) date!: string;
  @ApiProperty({ example: 'HU' }) countryCode!: string;
  @ApiProperty({
    oneOf: [
      { $ref: '#/components/schemas/AvailableNamedaysSectionModel' },
      { $ref: '#/components/schemas/DailyUnsupportedModel' },
      { $ref: '#/components/schemas/DailyUnavailableModel' },
    ],
    discriminator: {
      propertyName: 'status',
      mapping: {
        available: '#/components/schemas/AvailableNamedaysSectionModel',
        unsupported: '#/components/schemas/DailyUnsupportedModel',
        unavailable: '#/components/schemas/DailyUnavailableModel',
      },
    },
  })
  namedays!: AvailableNamedaysSectionModel | DailyUnsupportedModel | DailyUnavailableModel;
  @ApiProperty({
    oneOf: [
      { $ref: '#/components/schemas/AvailableDailyHolidaysModel' },
      { $ref: '#/components/schemas/DailyUnsupportedModel' },
      { $ref: '#/components/schemas/DailyUnavailableModel' },
    ],
    discriminator: {
      propertyName: 'status',
      mapping: {
        available: '#/components/schemas/AvailableDailyHolidaysModel',
        unsupported: '#/components/schemas/DailyUnsupportedModel',
        unavailable: '#/components/schemas/DailyUnavailableModel',
      },
    },
  })
  holidays!: AvailableDailyHolidaysModel | DailyUnsupportedModel | DailyUnavailableModel;
}
