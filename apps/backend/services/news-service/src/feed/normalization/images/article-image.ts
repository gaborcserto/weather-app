import type { NewsArticleImage } from '@weather-news/contracts';

import type { NewsSourceDefinition } from '../../../sources/news-sources';
import { field, type Namespaces, type Node } from '../../parsing/xml/feed-xml';
import { htmlImageCandidates } from './html-images';
import { selectImage } from './image-selection';
import { mediaImageCandidates } from './media-images';

const CONTENT_NAMESPACE = 'http://purl.org/rss/1.0/modules/content/';

export function articleImage(
  parts: readonly Node[],
  scope: Namespaces,
  source: NewsSourceDefinition,
): NewsArticleImage | null {
  const images = source.images;

  if (!images) {
    return null;
  }

  const candidates =
    images.extraction === 'media'
      ? mediaImageCandidates(parts, scope)
      : htmlImageCandidates(
          field([...parts], 'encoded', CONTENT_NAMESPACE, scope) ??
            field([...parts], 'description', '', scope),
        );

  return selectImage(candidates, images.hosts);
}
