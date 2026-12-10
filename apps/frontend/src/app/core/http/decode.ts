/**
 * Minimal runtime decoders for untrusted Gateway responses. Each reader either returns a value of
 * the declared type or throws {@link InvalidResponseError} naming the offending path.
 */
export class InvalidResponseError extends Error {
  constructor(readonly path: string) {
    super(`Invalid response at ${path}`);
    this.name = 'InvalidResponseError';
  }
}

export type Decoder<T> = (value: unknown, path: string) => T;
export type UnknownRecord = Readonly<Record<string, unknown>>;

export function record(value: unknown, path: string): UnknownRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidResponseError(path);
  }

  return value as UnknownRecord;
}

export function string(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new InvalidResponseError(path);
  }

  return value;
}

export function number(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new InvalidResponseError(path);
  }

  return value;
}

export function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new InvalidResponseError(path);
  }

  return value;
}

/** An ISO 8601 instant that the platform can parse. */
export function instant(value: unknown, path: string): string {
  const text = string(value, path);

  if (Number.isNaN(Date.parse(text))) {
    throw new InvalidResponseError(path);
  }

  return text;
}

export function nullable<T>(decode: Decoder<T>): Decoder<T | null> {
  return (value, path) => (value === null ? null : decode(value, path));
}

export function array<T>(decode: Decoder<T>, maxLength: number): Decoder<T[]> {
  return (value, path) => {
    if (!Array.isArray(value) || value.length > maxLength) {
      throw new InvalidResponseError(path);
    }

    return value.map((item: unknown, index) => decode(item, `${path}[${index}]`));
  };
}

export function oneOf<const T extends string>(options: readonly T[]): Decoder<T> {
  return (value, path) => {
    const match = options.find((option) => option === value);

    if (match === undefined) {
      throw new InvalidResponseError(path);
    }

    return match;
  };
}

/** Reads a named field and decodes it, extending the path for diagnostics. */
export function field<T>(source: UnknownRecord, name: string, decode: Decoder<T>, path: string): T {
  return decode(source[name], `${path}.${name}`);
}
