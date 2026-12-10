import { SyntaxValidator } from 'fast-xml-validator';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NewsXmlError, parseNewsXml } from './news-xml.parser';

const bytes = (xml: string): Uint8Array => Buffer.from(xml, 'utf8');

describe('parseNewsXml', () => {
  afterEach(() => vi.restoreAllMocks());

  it('preserves ordered text, attributes, namespace declarations and CDATA', () => {
    expect(
      parseNewsXml(
        bytes(
          '<r xmlns="urn:x" xmlns:p="urn:y"><p:id url="https://x.test/"> 001 </p:id><![CDATA[<b>árvíz</b>]]><v>true</v></r>',
        ),
      ),
    ).toEqual([
      {
        r: [
          { 'p:id': [{ '#text': ' 001 ' }], ':@': { '@_url': 'https://x.test/' } },
          { '#cdata': [{ '#text': '<b>árvíz</b>' }] },
          { v: [{ '#text': 'true' }] },
        ],
        ':@': { '@_xmlns': 'urn:x', '@_xmlns:p': 'urn:y' },
      },
    ]);
  });

  it('accepts a UTF-8 BOM and preserves supported entity representations', () => {
    expect(parseNewsXml(bytes('\ufeff<r>&amp; &#65; &#x1F600;</r>'))).toEqual([
      { r: [{ '#text': '&amp; &#65; &#x1F600;' }] },
    ]);
  });

  it.each(['', '   '])('rejects empty input', (xml) => {
    expect(() => parseNewsXml(bytes(xml))).toThrow(new NewsXmlError('INVALID_INPUT'));
  });

  it('rejects invalid UTF-8 and unsupported declared encoding', () => {
    expect(() => parseNewsXml(Uint8Array.from([0xff]))).toThrow(
      new NewsXmlError('INVALID_ENCODING'),
    );
    expect(() => parseNewsXml(bytes('<?xml version="1.0" encoding="iso-8859-1"?><r/>'))).toThrow(
      new NewsXmlError('INVALID_ENCODING'),
    );
  });

  it.each([
    '<!DOCTYPE r [<!ENTITY x "hello">]><r>&x;</r>',
    '<!DOCTYPE r SYSTEM "https://example.test/x"><r/>',
    '<r><![CDATA[<!DOCTYPE r>]]></r>',
  ])('rejects DTD markers conservatively', (xml) => {
    expect(() => parseNewsXml(bytes(xml))).toThrow(new NewsXmlError('PROHIBITED'));
  });

  it('enforces input and markup bounds before parsing', () => {
    const validate = vi.spyOn(SyntaxValidator, 'validate');
    expect(() => parseNewsXml(new Uint8Array(1024 * 1024 + 1))).toThrow(
      new NewsXmlError('TOO_LARGE'),
    );
    expect(() => parseNewsXml(bytes('<r>' + '<x/>'.repeat(4096) + '</r>'))).toThrow(
      new NewsXmlError('TOO_LARGE'),
    );
    expect(() => parseNewsXml(bytes('<r>' + '='.repeat(8193) + '</r>'))).toThrow(
      new NewsXmlError('TOO_LARGE'),
    );
    expect(validate).not.toHaveBeenCalled();
    validate.mockRestore();
    expect(parseNewsXml(bytes('<r>' + '<x/>'.repeat(4094) + '</r>'))).toBeDefined();
  });

  it('accepts a document exactly at the byte limit', () => {
    const xml = '<r>' + 'x'.repeat(1024 * 1024 - 7) + '</r>';
    expect(parseNewsXml(bytes(xml))).toBeDefined();
  });

  it('translates malformed and excessively nested documents without exposing content', () => {
    expect(() => parseNewsXml(bytes('<r><secret></r>'))).toThrow(new NewsXmlError('INVALID_XML'));
    expect(() => parseNewsXml(bytes('<x>'.repeat(70) + '</x>'.repeat(70)))).toThrow(
      new NewsXmlError('INVALID_XML'),
    );
  });

  it('maps validator failures without exposing their details', () => {
    vi.spyOn(SyntaxValidator, 'validate').mockImplementation(() => {
      throw new Error('private validation detail');
    });
    expect(() => parseNewsXml(bytes('<r/>'))).toThrow(new NewsXmlError('INVALID_XML'));
  });

  it('rejects dangerous element names without modifying prototypes', () => {
    expect(() => parseNewsXml(bytes('<r><__proto__>x</__proto__></r>'))).toThrow(
      new NewsXmlError('INVALID_XML'),
    );
    expect(Object.prototype).not.toHaveProperty('x');
  });
});
