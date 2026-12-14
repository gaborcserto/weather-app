import { type DefaultTreeAdapterMap, parseFragment } from 'parse5';

import { dimension, type ImageCandidate } from './image-selection';

type FragmentNode = DefaultTreeAdapterMap['childNode'];

const MAX_HTML_LENGTH = 200_000;
const MAX_NODES = 5_000;
const MAX_IMAGES = 8;
const TRACKING_PIXEL_SIZE = 2;

function attribute(node: FragmentNode, name: string): string | null {
  return 'attrs' in node ? (node.attrs.find((entry) => entry.name === name)?.value ?? null) : null;
}

function isTrackingPixel(width: number | null, height: number | null): boolean {
  return [width, height].some((size) => size !== null && size <= TRACKING_PIXEL_SIZE);
}

function imageCandidate(node: FragmentNode): ImageCandidate | null {
  const url = attribute(node, 'src')?.trim();
  const width = dimension(attribute(node, 'width'));
  const height = dimension(attribute(node, 'height'));

  return url && !isTrackingPixel(width, height) ? { url, width, height } : null;
}

// Parsed into an inert tree: no script runs and nothing is fetched; only img src and size
// attributes are read.
export function htmlImageCandidates(html: string | null): ImageCandidate[] {
  if (!html || html.length > MAX_HTML_LENGTH || !html.includes('<img')) {
    return [];
  }

  const fragment: DefaultTreeAdapterMap['documentFragment'] = parseFragment(html);
  const pending: FragmentNode[] = [...fragment.childNodes].reverse();
  const images: ImageCandidate[] = [];

  for (let visited = 0; pending.length > 0 && visited < MAX_NODES; visited++) {
    const node = pending.pop();

    if (!node) {
      break;
    }

    if (node.nodeName === 'img') {
      const candidate = imageCandidate(node);

      if (candidate) {
        images.push(candidate);
      }

      if (images.length === MAX_IMAGES) {
        break;
      }
    }

    if ('childNodes' in node) {
      pending.push(...[...node.childNodes].reverse());
    }
  }

  return images;
}
