import { isIP } from 'node:net';

import {
  NEWS_IMAGE_DIMENSION_MAX,
  NEWS_IMAGE_URL_MAX_LENGTH,
  type NewsArticleImage,
} from '@weather-news/contracts';

/** An image the feed offers for an item, before validation against the source's hosts. */
export interface ImageCandidate {
  readonly url: string;
  readonly width: number | null;
  readonly height: number | null;
}

/** Cards show images at about 16:9 and up to roughly 640 CSS pixels wide. */
const TARGET_ASPECT = 16 / 9;
const PREVIEW_MINIMUM_WIDTH = 480;
/** Path extensions of formats browsers display in an img element; extensionless paths pass. */
const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif']);

/** A publisher dimension attribute as a positive integer within the contract's bound. */
export function dimension(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,5}$/.test(value.trim())) {
    return null;
  }

  const parsed = Number(value.trim());

  return parsed > 0 && parsed <= NEWS_IMAGE_DIMENSION_MAX ? parsed : null;
}

function allowedExtension(pathname: string): boolean {
  const name = pathname.slice(pathname.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');

  return dot === -1 || IMAGE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

/**
 * The candidate's URL when it is an absolute HTTPS address, without credentials or a port, on one
 * of the source's image hosts, with a displayable or no file extension; null otherwise. The
 * fragment is dropped. The server never requests the image, so this decides what the browser
 * may load.
 */
export function imageUrl(raw: string, hosts: readonly string[]): string | null {
  if (!raw || raw.length > NEWS_IMAGE_URL_MAX_LENGTH || /[\s\\\p{Cc}]/u.test(raw)) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    isIP(host) !== 0 ||
    !hosts.includes(host) ||
    !allowedExtension(url.pathname)
  ) {
    return null;
  }

  url.hash = '';

  return url.href.length <= NEWS_IMAGE_URL_MAX_LENGTH ? url.href : null;
}

/** 0 for preview-sized images, 1 for unknown widths, 2 for small thumbnails. */
function sizeTier({ width }: ImageCandidate): number {
  if (width === null) {
    return 1;
  }

  return width >= PREVIEW_MINIMUM_WIDTH ? 0 : 2;
}

/** Distance from 16:9 in tenths, so near-equal crops fall back to the other criteria. */
function aspectDistance({ width, height }: ImageCandidate): number {
  return width !== null && height !== null
    ? Math.round(Math.abs(width / height - TARGET_ASPECT) * 10)
    : 10;
}

/**
 * Orders variants deterministically: a preview-sized image first, preferring a crop near 16:9
 * and then the smallest such width; then images of unknown size; then the largest thumbnail.
 * Feed order breaks every remaining tie.
 */
function compareCandidates(
  [a, aIndex]: readonly [ImageCandidate, number],
  [b, bIndex]: readonly [ImageCandidate, number],
): number {
  const tier = sizeTier(a) - sizeTier(b);

  if (tier !== 0) {
    return tier;
  }

  const aspect = aspectDistance(a) - aspectDistance(b);
  const width =
    sizeTier(a) === 0 ? (a.width ?? 0) - (b.width ?? 0) : (b.width ?? 0) - (a.width ?? 0);

  return aspect || width || aIndex - bIndex;
}

/** The best valid candidate on the source's hosts as contract image metadata, or null. */
export function selectImage(
  candidates: readonly ImageCandidate[],
  hosts: readonly string[],
): NewsArticleImage | null {
  const valid = candidates.flatMap((candidate, index) => {
    const url = imageUrl(candidate.url, hosts);

    return url === null ? [] : [[{ ...candidate, url }, index] as const];
  });
  const [best] = [...valid].sort(compareCandidates);

  return best ? { url: best[0].url, width: best[0].width, height: best[0].height } : null;
}
