import { XMLParser } from 'fast-xml-parser';
import { SyntaxValidator } from 'fast-xml-validator';

export type XmlErrorCode =
  | 'INVALID_INPUT'
  | 'TOO_LARGE'
  | 'INVALID_ENCODING'
  | 'PROHIBITED'
  | 'INVALID_XML';

const MAX_BYTES = 1024 * 1024;
const MAX_MARKUP_MARKERS = 4096;
const MAX_EQUALS_SIGNS = 8192;

export class NewsXmlError extends Error {
  constructor(readonly code: XmlErrorCode) {
    super(code);
    this.name = 'NewsXmlError';
  }
}

function decodeInput(input: Uint8Array): string {
  if (!(input instanceof Uint8Array) || input.length === 0) {
    throw new NewsXmlError('INVALID_INPUT');
  }
  if (input.byteLength > MAX_BYTES) {
    throw new NewsXmlError('TOO_LARGE');
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(input);
  } catch {
    throw new NewsXmlError('INVALID_ENCODING');
  }
}

function protectInput(xml: string): void {
  if (!xml.trim()) {
    throw new NewsXmlError('INVALID_INPUT');
  }

  // Deliberately conservative: even a literal DTD marker in a comment or CDATA is rejected.
  if (xml.includes('<!DOCTYPE') || xml.includes('<!ENTITY')) {
    throw new NewsXmlError('PROHIBITED');
  }

  const declaration = xml.match(/^\s*<\?xml\s+([^?]*)\?>/);
  const encoding = declaration?.[1]?.match(/\bencoding\s*=\s*(['"])(.*?)\1/i);

  if (encoding && encoding[2]?.toLowerCase() !== 'utf-8') {
    throw new NewsXmlError('INVALID_ENCODING');
  }

  let markers = 0;
  let equalsSigns = 0;

  for (const character of xml) {
    if (character === '<' && ++markers > MAX_MARKUP_MARKERS) {
      throw new NewsXmlError('TOO_LARGE');
    }
    if (character === '=' && ++equalsSigns > MAX_EQUALS_SIGNS) {
      throw new NewsXmlError('TOO_LARGE');
    }
  }
}

export function parseNewsXml(input: Uint8Array): unknown {
  const xml = decodeInput(input);
  protectInput(xml);

  try {
    SyntaxValidator.validate(xml);

    const parser = new XMLParser({
      preserveOrder: true,
      ignoreAttributes: false,
      parseTagValue: false,
      parseAttributeValue: false,
      trimValues: false,
      removeNSPrefix: false,
      cdataPropName: '#cdata',
      maxNestedTags: 64,
      // Preserve references so interpretation can decode them exactly once, outside CDATA.
      processEntities: false,
    });

    return parser.parse(xml);
  } catch {
    throw new NewsXmlError('INVALID_XML');
  }
}
