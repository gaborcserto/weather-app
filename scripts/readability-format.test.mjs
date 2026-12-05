import assert from 'node:assert/strict';
import test from 'node:test';

import { boundaries, format } from './readability-core.mjs';

test('separates implemented top-level functions and preserves CRLF and behavior', () => {
  const source = 'function first() { return 1; }\r\nfunction second() { return first() + 1; }\r\n';
  const fixed = format(source);

  assert.equal(fixed, source.replace('}\r\nfunction', '}\r\n\r\nfunction'));
  assert.equal(format(fixed), fixed);
  assert.equal(Function(`${source}; return second();`)(), Function(`${fixed}; return second();`)());
  assert.equal(boundaries(fixed).length, 0);
});

test('preserves overloads, nested functions, members and function variables', () => {
  const source = `function value(input: string): string;
function value(input: string) { return input; }
const one = () => 1;
const two = () => 2;
class Example { one() {} two() {} }
function outer() { function a() {} function b() {} }
`;

  assert.equal(boundaries(source, 'sample.ts').length, 0);
  assert.equal(format(source, 'sample.ts'), source);
});

test('leaves comments and same-line boundaries for manual correction', () => {
  for (const gap of [' // trailing\n// leading\n', '\n/* comment\n\ncontent */\n', ' ']) {
    const source = `function a() {}${gap}function b() {}`;

    assert.equal(boundaries(source)[0].fixable, false);
    assert.equal(format(source), source);
  }

  const separated = 'function a() {}\n// comment\n\nfunction b() {}';
  assert.equal(boundaries(separated).length, 0);
  assert.equal(format(separated), separated);
});

test('accepts cohesive setup, assertions, AAA and multiline operations', () => {
  const source = `test('scenario', async () => {
  const fixture = {
    value: 1,
  };
  const mock = jest.fn().mockResolvedValue(fixture);
  const result = await mock();
  expect(result).toEqual(fixture);
  register(() => {
    work();
  });

  const response = await request();

  expect(response.status).toBe(200);
});`;

  assert.equal(boundaries(source, 'sample.spec.ts').length, 0);
  assert.equal(format(source, 'sample.spec.ts'), source);
});
