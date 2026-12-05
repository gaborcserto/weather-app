import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';

import { boundaries } from './readability-core.mjs';

const runner = fileURLToPath(new URL('./readability.mjs', import.meta.url));

function createFixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'weather-readability-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  return directory;
}

function run(cwd, ...args) {
  return spawnSync(process.execPath, [runner, ...args], { cwd, encoding: 'utf8', timeout: 10000 });
}

test('targeted selection inspects only the requested file', (t) => {
  const cwd = createFixture(t);
  writeFileSync(
    path.join(cwd, 'bad.ts'),
    'function one() { return 1; }\nfunction two() { return 2; }\n',
  );
  writeFileSync(path.join(cwd, 'good.spec.ts'), 'export const value = 1;\n');
  const result = run(cwd, '--files', 'good.spec.ts');

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Inspected 1 source files; 0 readability violations/);

  const finding = run(cwd, '--verbose', '--files', 'bad.ts');

  assert.equal(finding.status, 1);
  assert.match(finding.stdout, /Expected at least one blank line at this boundary/);
});

test('repository selection finds source while excluding generated and dependency files', (t) => {
  const cwd = createFixture(t);
  mkdirSync(path.join(cwd, 'src'));
  mkdirSync(path.join(cwd, 'dist'));
  mkdirSync(path.join(cwd, 'node_modules'));
  writeFileSync(path.join(cwd, 'src', 'sample.ts'), 'export const value = 1;\n');
  writeFileSync(path.join(cwd, 'dist', 'generated.ts'), 'const = ;');
  writeFileSync(path.join(cwd, 'node_modules', 'vendor.ts'), 'const = ;');
  const init = spawnSync('git', ['init', '-q'], { cwd, timeout: 10000 });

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
    'export function total(value: number) {\n  return value + 1;\n}\nfunction result() { return total(2); }\n';
  writeFileSync(file, original);
  const first = run(cwd, '--write', '--files', 'fix.ts');

  assert.equal(first.status, 0, first.stdout + first.stderr);

  const fixed = readFileSync(file, 'utf8');

  assert.notEqual(fixed, original);
  assert.match(fixed, /}\n\nfunction result/);
  assert.equal(boundaries(fixed, 'fix.ts').length, 0);
  assert.equal(run(cwd, '--write', '--files', 'fix.ts').status, 0);
  assert.equal(readFileSync(file, 'utf8'), fixed);

  const executable = fixed.replace('export ', '').replace('value: number', 'value');

  assert.equal(Function(`${executable}; return result();`)(), 3);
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

test('default selection reads tracked and unignored files from the working tree', (t) => {
  const cwd = createFixture(t);
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 10000 });

  assert.equal(git('init', '-q').status, 0);

  writeFileSync(path.join(cwd, '.gitignore'), 'ignored.ts\n');
  writeFileSync(path.join(cwd, 'tracked.ts'), 'const value = 1;\n');

  assert.equal(git('add', 'tracked.ts').status, 0);

  writeFileSync(
    path.join(cwd, 'tracked.ts'),
    'function one() { return 1; }\nfunction two() { return 2; }\n',
  );
  writeFileSync(path.join(cwd, 'untracked.ts'), 'const value = 2;\n');
  writeFileSync(path.join(cwd, 'ignored.ts'), 'const = ;');

  const result = run(cwd);

  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /Inspected 2 source files; 1 readability violations/);
  assert.equal(git('show', ':tracked.ts').stdout, 'const value = 1;\n');
});

test('explicit selection skips unsupported and excluded files', (t) => {
  const cwd = createFixture(t);
  mkdirSync(path.join(cwd, 'vendor'));
  writeFileSync(path.join(cwd, 'vendor', 'bad.ts'), 'const = ;');
  writeFileSync(path.join(cwd, 'readme.txt'), 'const = ;');

  const result = run(cwd, '--files', 'vendor/bad.ts', 'readme.txt');

  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Inspected 0 source files/);
});

test('reports unfixed required comment boundaries as failures rather than parse errors', (t) => {
  const cwd = createFixture(t);
  const content = 'function x() {} // trailing\n// leading\nfunction y() {}';
  writeFileSync(path.join(cwd, 'ambiguous.ts'), content);
  const result = run(cwd, '--write', '--files', 'ambiguous.ts');

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /readability\/unfixed/);
  assert.match(result.stdout, /0 parse errors/);
  assert.equal(readFileSync(path.join(cwd, 'ambiguous.ts'), 'utf8'), content);
});

test('reports invalid invocation as operational', (t) => {
  const cwd = createFixture(t);
  const result = run(cwd, '--invalid-option');

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /readability\/operational/);
});

test('reports objective rule identifiers and line and column', (t) => {
  const cwd = createFixture(t);
  writeFileSync(path.join(cwd, 'case.ts'), 'function x() {}\nfunction y() {}');
  const result = run(cwd, '--verbose', '--files', 'case.ts');

  assert.equal(result.status, 1);
  assert.match(result.stdout, /case\.ts:2:1: readability\/function-spacing/);
});
