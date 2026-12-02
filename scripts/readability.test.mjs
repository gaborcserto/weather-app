import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';

import { boundaries, format } from './readability-core.mjs';

const runner = fileURLToPath(new URL('./readability.mjs', import.meta.url));

test('separates class accessors while preserving comments and newline style', () => {
  const source =
    'class Counter {\r\n  count = 0;\r\n  get value() { return this.count; }\r\n  set value(value: number) { this.count = value; }\r\n}\r\n';
  const expected =
    'class Counter {\r\n  count = 0;\r\n\r\n  get value() { return this.count; }\r\n\r\n  set value(value: number) { this.count = value; }\r\n}\r\n';

  assert.equal(boundaries(source, 'counter.ts').length, 2);
  assert.equal(format(source, 'counter.ts'), expected);
  assert.equal(format(expected, 'counter.ts'), expected);
  const commented =
    'class Counter {\n  count = 0;\n  // Public value.\n  get value() { return this.count; }\n}\n';
  assert.equal(format(commented, 'counter.ts'), commented);
});

test('keeps adjacent ordinary declarations and test assertions together', () => {
  const source =
    'const latitude = 47.5;\nconst longitude = 19;\nit("coordinates", () => {\n  expect(latitude).toBe(47.5);\n  expect(longitude).toBe(19);\n});\n';

  assert.equal(boundaries(source, 'location.spec.ts').length, 0);
});

function createFixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'weather-readability-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  return directory;
}

function run(cwd, ...args) {
  return spawnSync(process.execPath, [runner, ...args], { cwd, encoding: 'utf8' });
}

test('accepts readable implementation and test TypeScript', () => {
  const source = 'export function value() {\n  return 1;\n}\n\nvalue();\n';
  assert.deepEqual(boundaries(source, 'sample.spec.ts'), []);
});

test('detects logical gaps and reports multiple violations', () => {
  const source = 'const one = () => 1;\nconst two = () => 2;\nconst three = () => 3;\n';
  assert.equal(boundaries(source).length, 2);
});

test('targeted selection inspects only the requested file', (t) => {
  const cwd = createFixture(t);
  writeFileSync(path.join(cwd, 'bad.ts'), 'const one = () => 1;\nconst two = () => 2;\n');
  writeFileSync(path.join(cwd, 'good.spec.ts'), 'export const value = 1;\n');
  const result = run(cwd, '--files', 'good.spec.ts');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Inspected 1 source files; 0 readability violations/);
});

test('repository selection finds source while excluding generated and dependency files', (t) => {
  const cwd = createFixture(t);
  mkdirSync(path.join(cwd, 'src'));
  mkdirSync(path.join(cwd, 'dist'));
  mkdirSync(path.join(cwd, 'node_modules'));
  writeFileSync(path.join(cwd, 'src', 'sample.ts'), 'export const value = 1;\n');
  writeFileSync(path.join(cwd, 'dist', 'generated.ts'), 'const = ;');
  writeFileSync(path.join(cwd, 'node_modules', 'vendor.ts'), 'const = ;');
  const init = spawnSync('git', ['init', '-q'], { cwd });
  assert.equal(init.status, 0, init.stderr);
  const result = run(cwd);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Inspected 1 source files/);
});

test('invalid syntax produces a located parse diagnostic', (t) => {
  const cwd = createFixture(t);
  writeFileSync(path.join(cwd, 'invalid.ts'), '// header\nconst = ;\n');
  const result = run(cwd, '--files', 'invalid.ts');
  assert.equal(result.status, 1);
  assert.match(result.stdout, /invalid.ts:2:7: readability\/parse/);
});

test('write fixes spacing idempotently and preserves TypeScript behavior', (t) => {
  const cwd = createFixture(t);
  const file = path.join(cwd, 'fix.ts');
  const original =
    'export function total(value: number) {\n  return value + 1;\n}\nconst result = total(2);\n';
  writeFileSync(file, original);
  const first = run(cwd, '--write', '--files', 'fix.ts');
  assert.equal(first.status, 0, first.stdout + first.stderr);
  const fixed = readFileSync(file, 'utf8');
  assert.notEqual(fixed, original);
  assert.match(fixed, /}\n\nconst result/);
  assert.equal(boundaries(fixed, 'fix.ts').length, 0);
  assert.equal(run(cwd, '--write', '--files', 'fix.ts').status, 0);
  assert.equal(readFileSync(file, 'utf8'), fixed);
  const executable = fixed.replace('export ', '').replace('value: number', 'value');
  assert.equal(Function(`${executable}; return result;`)(), 3);
});

test('rejects empty selections, directories, and missing selected paths', (t) => {
  const cwd = createFixture(t);
  mkdirSync(path.join(cwd, 'src'));
  assert.notEqual(run(cwd, '--files').status, 0);
  const directory = run(cwd, '--files', 'src');
  assert.notEqual(directory.status, 0);
  assert.match(directory.stderr, /Expected a TypeScript file, received directory/);
  const missing = run(cwd, '--files', 'missing.ts');
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Selected path does not exist/);
});
