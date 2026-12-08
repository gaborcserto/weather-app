export type Node = Record<string, unknown>;
export type Namespaces = ReadonlyMap<string, string>;

const entities: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function record(value: unknown): Node | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null;
}

export function attributes(node: Node): Node {
  return record(node[':@']) ?? {};
}

export function children(node: Node, name: string): Node[] {
  const value = node[name];

  return Array.isArray(value)
    ? value.map(record).filter((entry): entry is Node => entry !== null)
    : [];
}

export function elementName(node: Node): string | undefined {
  return Object.keys(node).find(
    (key) => key !== ':@' && !key.startsWith('#') && !key.startsWith('?'),
  );
}

export function documentRoot(parsed: unknown): Node | null {
  if (!Array.isArray(parsed)) {
    return null;
  }

  let root: Node | null = null;

  for (const value of parsed) {
    const node = record(value);

    if (!node || elementName(node) === undefined) {
      continue;
    }

    if (root) {
      return null;
    }

    root = node;
  }

  return root;
}

export function namespaceScope(node: Node, inherited: Namespaces): Namespaces {
  const scope = new Map(inherited);

  for (const [key, value] of Object.entries(attributes(node))) {
    if (typeof value !== 'string') {
      continue;
    }

    if (key === '@_xmlns') {
      scope.set('', value);
    } else if (key.startsWith('@_xmlns:')) {
      scope.set(key.slice(8), value);
    }
  }

  return scope;
}

export function matches(node: Node, local: string, uri: string, inherited: Namespaces): boolean {
  const name = elementName(node);

  if (!name) {
    return false;
  }

  const parts = name.split(':');

  if (parts.length > 2 || parts.at(-1) !== local) {
    return false;
  }

  const scope = namespaceScope(node, inherited);
  const prefix = parts.length === 2 ? parts[0] : '';

  if (prefix === undefined || (prefix && !scope.has(prefix))) {
    return false;
  }

  return (scope.get(prefix) ?? '') === uri;
}

export function decodeText(value: string): string | null {
  let invalid = false;

  const decoded = value.replace(/&([^;\s<&]*);/g, (original: string, reference: string) => {
    if (Object.hasOwn(entities, reference)) {
      return entities[reference] ?? original;
    }
    if (/^#(?:[0-9]+|x[0-9a-fA-F]+)$/.test(reference)) {
      const code =
        reference[1] === 'x'
          ? Number.parseInt(reference.slice(2), 16)
          : Number.parseInt(reference.slice(1), 10);

      if (
        code === 9 ||
        code === 10 ||
        code === 13 ||
        (code >= 32 && code <= 0xd7ff) ||
        (code >= 0xe000 && code <= 0xfffd) ||
        (code >= 0x10000 && code <= 0x10ffff)
      ) {
        return String.fromCodePoint(code);
      }
    }

    invalid = true;

    return original;
  });

  return invalid || /&(?:#|[A-Za-z])[^;\s<&]*$/.test(value) ? null : decoded;
}

export function text(node: Node): string | null {
  const name = elementName(node);

  if (!name) {
    return null;
  }

  let result = '';

  for (const child of children(node, name)) {
    if (typeof child['#text'] === 'string') {
      const decoded = decodeText(child['#text']);

      if (decoded === null) {
        return null;
      }

      result += decoded;
    } else if (Array.isArray(child['#cdata'])) {
      for (const part of child['#cdata']) {
        const entry = record(part);

        if (typeof entry?.['#text'] !== 'string') {
          return null;
        }

        result += entry['#text'];
      }
    } else {
      return null;
    }
  }

  return result.trim();
}

export function field(nodes: Node[], local: string, uri: string, scope: Namespaces): string | null {
  const node = nodes.find((entry) => matches(entry, local, uri, scope));

  return node ? text(node) : null;
}
