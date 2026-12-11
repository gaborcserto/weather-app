/**
 * Where a source's feed carries article images: Media RSS and image enclosures (`media`), or
 * images embedded in the item's HTML content (`html`).
 */
export type NewsImageExtraction = 'media' | 'html';

/**
 * How a source's feed images are extracted when `NEWS_IMAGES_ENABLED` is true. Extraction is a
 * technical capability, not a permission: publisher terms recorded in docs/development.md still
 * apply to whoever operates the application.
 */
export interface NewsImageConfiguration {
  readonly extraction: NewsImageExtraction;
  /** Exact HTTPS hostnames the source's images are served from; any other host is ignored. */
  readonly hosts: readonly string[];
}
