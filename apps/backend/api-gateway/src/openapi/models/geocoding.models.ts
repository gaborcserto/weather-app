import { ApiProperty } from '@nestjs/swagger';

import { CoordinatesModel, FreshnessModel } from './common.models';

export class GeocodingLocationModel extends CoordinatesModel {
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) country!: string | null;
  @ApiProperty({ type: String, nullable: true }) countryCode!: string | null;
  @ApiProperty({ type: String, isArray: true }) administrativeAreas!: string[];
  @ApiProperty({ type: String, nullable: true, example: 'Europe/Budapest' }) timezone!:
    | string
    | null;
}

export class GeocodingResponseModel {
  @ApiProperty({ type: () => GeocodingLocationModel, isArray: true })
  locations!: GeocodingLocationModel[];
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}
