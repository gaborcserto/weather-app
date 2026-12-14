export type NewsImageExtraction = 'media' | 'html';

// Extraction is a technical capability, not permission: publisher terms in docs/development.md
// still apply.
export interface NewsImageConfiguration {
  readonly extraction: NewsImageExtraction;
  /** Exact HTTPS hostnames the source's images are served from; any other host is ignored. */
  readonly hosts: readonly string[];
}
