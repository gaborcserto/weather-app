import { ApiProperty } from '@nestjs/swagger';

import { CoordinatesModel, FreshnessModel } from './common.models';

export class GeographicExtentModel {
  @ApiProperty({ example: 47.59 }) south!: number;
  @ApiProperty({ example: 17.5, description: 'Greater than east when crossing the antimeridian' })
  west!: number;
  @ApiProperty({ example: 47.74 }) north!: number;
  @ApiProperty({ example: 17.8 }) east!: number;
}

export class GeocodingLocationModel extends CoordinatesModel {
  @ApiProperty({
    required: false,
    example: 2761369,
    description: 'Opaque, stable place ID, the same in every language; absent for reverse lookups',
  })
  id?: number;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) country!: string | null;
  @ApiProperty({ type: String, nullable: true }) countryCode!: string | null;
  @ApiProperty({ type: String, isArray: true }) administrativeAreas!: string[];
  @ApiProperty({ type: String, nullable: true, example: 'Europe/Budapest' }) timezone!:
    | string
    | null;
  @ApiProperty({
    type: () => GeographicExtentModel,
    required: false,
    description: 'Extent of the named settlement, when known (reverse lookups)',
  })
  extent?: GeographicExtentModel;
}

export class GeocodingResponseModel {
  @ApiProperty({ type: () => GeocodingLocationModel, isArray: true })
  locations!: GeocodingLocationModel[];
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class GeocodingLookupResponseModel {
  @ApiProperty({ type: () => GeocodingLocationModel, nullable: true })
  location!: GeocodingLocationModel | null;
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class GeocodingReverseResponseModel {
  @ApiProperty({ type: () => GeocodingLocationModel, nullable: true })
  location!: GeocodingLocationModel | null;
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}
