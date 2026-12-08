export interface HttpCachePolicy {
  readonly retain: boolean;
  readonly freshForMs: number;
  readonly staleForMs: number;
}

const MAX_FRESH_MS = 15 * 60 * 1000;
const MAX_STALE_MS = 60 * 60 * 1000;

function seconds(value: string | undefined): number | undefined {
  if (value === undefined || !/^\d+$/.test(value)) {
    return undefined;
  }

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function parseDirectives(headers: Readonly<Record<string, string>>) {
  const normalized: Record<string, string> = {};
  let duplicateHeader = false;

  for (const [name, value] of Object.entries(headers)) {
    const key = name.toLowerCase();
    duplicateHeader ||= Object.hasOwn(normalized, key);
    normalized[key] = value;
  }

  const directives = new Map<string, string | undefined>();
  let invalid = duplicateHeader;

  for (const part of (normalized['cache-control'] ?? '').split(',')) {
    if (!part.trim()) {
      continue;
    }

    const match = /^\s*([\w-]+)(?:\s*=\s*(\d+))?\s*$/.exec(part);

    if (!match || !match[1]) {
      invalid = true;
      break;
    }

    const name = match[1].toLowerCase();

    if (directives.has(name)) {
      invalid = true;
      break;
    }

    directives.set(name, match[2]);
  }

  const vary = normalized.vary?.trim();
  const retain =
    !invalid &&
    !directives.has('no-store') &&
    !directives.has('private') &&
    !directives.has('must-understand') &&
    !vary;

  if (!retain) {
    return null;
  }

  return { normalized, directives };
}

export function httpCachePolicy(
  headers: Readonly<Record<string, string>>,
  now: number,
  requestStartedAt = now,
): HttpCachePolicy {
  const parsed = parseDirectives(headers);

  if (!parsed) {
    return { retain: false, freshForMs: 0, staleForMs: 0 };
  }

  const { normalized, directives } = parsed;

  const age = normalized.age === undefined ? 0 : seconds(normalized.age);
  const date = normalized.date === undefined ? now : Date.parse(normalized.date);
  const expires = normalized.expires === undefined ? undefined : Date.parse(normalized.expires);
  const maxAgeName = directives.has('s-maxage') ? 's-maxage' : 'max-age';
  const maxAge = seconds(directives.get(maxAgeName));
  const hasMaxAge = directives.has(maxAgeName);

  if (age === undefined || !Number.isFinite(date) || (hasMaxAge && maxAge === undefined)) {
    return { retain: true, freshForMs: 0, staleForMs: 0 };
  }

  const lifetime = hasMaxAge
    ? (maxAge ?? 0) * 1000
    : expires !== undefined && Number.isFinite(expires)
      ? Math.max(0, expires - date)
      : 0;
  const responseDelay = Math.max(0, now - requestStartedAt);
  const currentAge = Math.max(age * 1000 + responseDelay, Math.max(0, now - date));
  const freshForMs = directives.has('no-cache')
    ? 0
    : Math.max(0, Math.min(MAX_FRESH_MS, lifetime - currentAge));
  const staleSeconds = seconds(directives.get('stale-if-error'));
  const mustRevalidate =
    (!hasMaxAge && (expires === undefined || !Number.isFinite(expires))) ||
    directives.has('no-cache') ||
    directives.has('must-revalidate') ||
    directives.has('proxy-revalidate') ||
    directives.has('s-maxage');
  const staleForMs =
    mustRevalidate || staleSeconds === undefined
      ? 0
      : Math.max(
          0,
          Math.min(MAX_STALE_MS, lifetime + staleSeconds * 1000 - currentAge - freshForMs),
        );

  return { retain: true, freshForMs, staleForMs };
}
