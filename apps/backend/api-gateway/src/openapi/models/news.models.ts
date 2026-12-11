import { ApiProperty } from '@nestjs/swagger';

import {
  NEWS_IMAGE_DIMENSION_MAX,
  NEWS_IMAGE_URL_MAX_LENGTH,
  NEWS_SOURCE_REGIONS,
  NEWS_UNAVAILABLE_REASONS,
  type NewsSourceRegion,
  type NewsUnavailableReason,
} from '@weather-news/contracts';

import { FreshnessModel } from './common.models';

export class NewsSourceModel {
  @ApiProperty({ example: 'dw-en' }) id!: string;
  @ApiProperty({ example: 'Deutsche Welle English' }) name!: string;
  @ApiProperty({ example: 'en' }) language!: string;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ enum: NEWS_SOURCE_REGIONS }) region!: NewsSourceRegion;
}

export class NewsCatalogModel {
  @ApiProperty({ type: () => NewsSourceModel, isArray: true }) sources!: NewsSourceModel[];
}

export class NewsArticleImageModel {
  @ApiProperty({
    format: 'uri',
    pattern: '^https://',
    maxLength: NEWS_IMAGE_URL_MAX_LENGTH,
    example: 'https://images.example.com/article.jpg',
    description: 'Publisher-hosted image URL from an allowlisted host; loaded directly by clients.',
  })
  url!: string;
  @ApiProperty({ type: Number, nullable: true, minimum: 1, maximum: NEWS_IMAGE_DIMENSION_MAX })
  width!: number | null;
  @ApiProperty({ type: Number, nullable: true, minimum: 1, maximum: NEWS_IMAGE_DIMENSION_MAX })
  height!: number | null;
}

export class NewsArticleModel {
  @ApiProperty({ example: 'dw-en:article-1' }) id!: string;
  @ApiProperty({ example: 'dw-en' }) sourceId!: string;
  @ApiProperty({ example: 'Example headline' }) title!: string;
  @ApiProperty({ format: 'uri', pattern: '^https?://', example: 'https://example.com/article' })
  url!: string;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Publisher-supplied publication time normalized to UTC, or null when absent.',
  })
  publishedAt!: string | null;
  @ApiProperty({
    type: () => NewsArticleImageModel,
    required: false,
    description:
      'Present only when NEWS_IMAGES_ENABLED is true and the feed supplies a valid image from one of the source image hosts.',
  })
  image?: NewsArticleImageModel;
}

export class AvailableNewsSourceModel {
  @ApiProperty({ example: 'dw-en' }) sourceId!: string;
  @ApiProperty({ enum: ['available'] }) status!: 'available';
  @ApiProperty({ type: () => FreshnessModel }) freshness!: FreshnessModel;
}

export class UnavailableNewsSourceModel {
  @ApiProperty({ example: 'guardian-world' }) sourceId!: string;
  @ApiProperty({ enum: ['unavailable'] }) status!: 'unavailable';
  @ApiProperty({ enum: NEWS_UNAVAILABLE_REASONS }) reason!: NewsUnavailableReason;
}

export class NewsResponseModel {
  @ApiProperty({ type: () => NewsArticleModel, isArray: true, maxItems: 100 })
  articles!: NewsArticleModel[];
  @ApiProperty({
    type: 'array',
    maxItems: 10,
    items: {
      oneOf: [
        { $ref: '#/components/schemas/AvailableNewsSourceModel' },
        { $ref: '#/components/schemas/UnavailableNewsSourceModel' },
      ],
      discriminator: {
        propertyName: 'status',
        mapping: {
          available: '#/components/schemas/AvailableNewsSourceModel',
          unavailable: '#/components/schemas/UnavailableNewsSourceModel',
        },
      },
    },
  })
  sources!: (AvailableNewsSourceModel | UnavailableNewsSourceModel)[];
}
