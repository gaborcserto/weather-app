import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

import { isPublicAddress } from '../transport/public-address';

const isoDatePattern =
  /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;
const rfcDatePattern =
  /^(?:[A-Za-z]{3},\s+)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})\s+\d{2}:\d{2}(?::\d{2})?\s+(?:[+-]\d{4}|GMT|UT|EST|EDT|CST|CDT|MST|MDT|PST|PDT)$/i;
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function articleUrl(raw: string, base: string): string | null {
  if (!raw || /[\s\\\p{Cc}]/u.test(raw)) {
    return null;
  }

  try {
    const url = new URL(raw, base);
    const host = url.hostname
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '')
      .toLowerCase();

    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      (isIP(host) !== 0 && !isPublicAddress(host))
    ) {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
}

export function publicationDate(value: string | null): string | null {
  if (!value) {
    return null;
  }

  const iso = isoDatePattern.exec(value);
  const rfc = iso ? null : rfcDatePattern.exec(value);

  const year = Number(iso?.[1] ?? rfc?.[3]);
  const month = iso ? Number(iso[2]) : months.indexOf(rfc?.[2]?.toLowerCase() ?? '') + 1;
  const day = Number(iso?.[3] ?? rfc?.[1]);

  if ((!iso && !rfc) || month < 1 || month > 12 || day < 1) {
    return null;
  }

  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);

  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day
  ) {
    return null;
  }

  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

export function articleId(sourceId: string, value: string | null, url: string): string {
  const identity = value && value.length <= 2048 ? value : url;

  return createHash('sha256')
    .update(JSON.stringify([sourceId, identity]))
    .digest('hex');
}
