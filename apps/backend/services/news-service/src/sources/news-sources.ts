import type { NewsSource } from '@weather-news/contracts';

import { europeanNewsSources } from './european.sources';
import { hungarianNewsSources } from './hungarian.sources';
import { internationalNewsSources } from './international.sources';
import type { NewsImageConfiguration } from './news-source-images';

export interface NewsSourceDefinition extends NewsSource {
  readonly feedUrl: string;
  readonly enabled: boolean;
  readonly redirectHosts?: readonly string[];
  readonly images?: NewsImageConfiguration;
}

export const configuredNewsSources: readonly NewsSourceDefinition[] = [
  ...hungarianNewsSources,
  ...europeanNewsSources,
  ...internationalNewsSources,
];
