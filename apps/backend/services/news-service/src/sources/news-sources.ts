import type { NewsSource } from '@weather-news/contracts';

import { europeanNewsSources } from './european.sources';
import { hungarianNewsSources } from './hungarian.sources';
import { internationalNewsSources } from './international.sources';

export interface NewsSourceDefinition extends NewsSource {
  readonly feedUrl: string;
  readonly enabled: boolean;
  /** Additional explicitly approved HTTPS hostnames; original host is always allowed. */
  readonly redirectHosts?: readonly string[];
  /** Source-specific storage policy, subject to response cache directives. */
  readonly cachePolicy: 'no-store' | 'revalidate';
  /** Maximum permitted stale fallback after expiry; absent means stale reuse is forbidden. */
  readonly staleIfErrorMs?: number;
}

export const configuredNewsSources: readonly NewsSourceDefinition[] = [
  ...hungarianNewsSources,
  ...europeanNewsSources,
  ...internationalNewsSources,
];
