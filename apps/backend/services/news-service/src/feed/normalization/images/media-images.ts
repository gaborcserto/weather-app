import {
  attributes,
  children,
  decodeText,
  elementName,
  matches,
  namespaceScope,
  type Namespaces,
  type Node,
} from '../../parsing/xml/feed-xml';
import { dimension, type ImageCandidate } from './image-selection';

/** Media RSS namespace; some publishers omit its trailing slash. */
const MEDIA_NAMESPACES = ['http://search.yahoo.com/mrss/', 'http://search.yahoo.com/mrss'];
/** Image types browsers display in an img element; audio, video and anything else is ignored. */
const IMAGE_TYPE = /^image\/(?:jpeg|png|webp|avif)$/i;
/** Bounds the work spent on one item's media elements. */
const MAX_MEDIA_ELEMENTS = 32;

function attribute(node: Node, name: string): string | null {
  const value = attributes(node)[`@_${name}`];

  return typeof value === 'string' ? decodeText(value.trim()) : null;
}

function isMedia(node: Node, local: string, scope: Namespaces): boolean {
  return MEDIA_NAMESPACES.some((uri) => matches(node, local, uri, scope));
}

function candidate(node: Node): ImageCandidate | null {
  const url = attribute(node, 'url');

  return url
    ? {
        url,
        width: dimension(attribute(node, 'width')),
        height: dimension(attribute(node, 'height')),
      }
    : null;
}

/**
 * Whether a media:content element is an image. An explicit medium or type decides; an element
 * with neither counts only when its URL path names an image file, which URL validation checks.
 */
function isImageContent(node: Node): boolean {
  const medium = attribute(node, 'medium');
  const type = attribute(node, 'type');

  if (medium !== null || type !== null) {
    return (medium === null || medium === 'image') && (type === null || IMAGE_TYPE.test(type));
  }

  const path = (attribute(node, 'url') ?? '').split(/[?#]/u)[0] ?? '';

  return /\.(?:jpe?g|png|webp|avif)$/i.test(path);
}

function mediaCandidate(node: Node, scope: Namespaces): ImageCandidate | null {
  if (matches(node, 'enclosure', '', scope)) {
    const type = attribute(node, 'type');

    return type !== null && IMAGE_TYPE.test(type) ? candidate(node) : null;
  }

  if (
    isMedia(node, 'thumbnail', scope) ||
    (isMedia(node, 'content', scope) && isImageContent(node))
  ) {
    return candidate(node);
  }

  return null;
}

/** The item's direct media elements, with those of its Media RSS groups in place. */
function mediaElements(parts: readonly Node[], scope: Namespaces): [Node, Namespaces][] {
  return parts.flatMap((node): [Node, Namespaces][] => {
    const nodeScope = namespaceScope(node, scope);
    const name = elementName(node);

    return isMedia(node, 'group', scope) && name
      ? children(node, name).map((child): [Node, Namespaces] => [child, nodeScope])
      : [[node, scope]];
  });
}

/**
 * Image candidates from an RSS item's image enclosures, Media RSS thumbnails and image content,
 * including those inside media:group, in feed order. Malformed elements are skipped.
 */
export function mediaImageCandidates(parts: readonly Node[], scope: Namespaces): ImageCandidate[] {
  return mediaElements(parts, scope)
    .slice(0, MAX_MEDIA_ELEMENTS)
    .flatMap(([node, nodeScope]) => {
      const found = mediaCandidate(node, nodeScope);

      return found ? [found] : [];
    });
}
