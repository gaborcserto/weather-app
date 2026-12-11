import type { NewsSource } from '@weather-news/contracts';

import { europeanNewsSources } from './european.sources';
import { hungarianNewsSources } from './hungarian.sources';
import { internationalNewsSources } from './international.sources';
import type { NewsImageConfiguration } from './news-source-images';

export interface NewsSourceDefinition extends NewsSource {
  readonly feedUrl: string;
  readonly enabled: boolean;
  /** Additional explicitly approved HTTPS hostnames; original host is always allowed. */
  readonly redirectHosts?: readonly string[];
  /** Image extraction for the source; absent when its feed carries no usable images. */
  readonly images?: NewsImageConfiguration;
}

export const configuredNewsSources: readonly NewsSourceDefinition[] = [
  ...hungarianNewsSources,
  ...europeanNewsSources,
  ...internationalNewsSources,
];
