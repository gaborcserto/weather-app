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
  assert.equal(
    format(commented, 'counter.ts'),
    commented.replace('  // Public value.', '\n  // Public value.'),
  );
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
  return spawnSync(process.execPath, [runner, ...args], { cwd, encoding: 'utf8', timeout: 10000 });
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

test('control flow requires a boundary on either side', () => {
  for (const statement of [
    'if (ready) {}',
    'for (;;) { break; }',
    'while (ready) {}',
    'switch (value) { default: break; }',
    'try {} catch (error) {} finally {}',
  ]) {
    assert.equal(boundaries(`work();\n${statement}\nfinish();\n`).length, 2, statement);
    assert.equal(boundaries(`work();\n\n${statement}\n\nfinish();\n`).length, 0, statement);
  }
});

test('declaration, member and return boundaries respect overloads and TSX', () => {
  const cases = [
    ['const value = 1;\nconst callback = () => value;\n', 0],
    ['const value = 1;\nfunction get() { return value; }\n', 1],
    [
      'class Box {\n value = 1;\n constructor() {}\n method() {}\n get item() { return this.value; }\n set item(v: number) {}\n}',
      4,
    ],
    ['function get() {\n const value = 1;\n return value;\n}', 1],
    [
      'function get(v: string): string;\nfunction get(v: number): number;\nfunction get(v: string | number) { return v; }',
      0,
    ],
    ['const view = <div />;\nconst render = () => <span />;', 1],
    ['const first = () => 1; const second = () => 2;', 0],
    ['const first = () => 1;\n\nconst second = () => 2;', 0],
    ['const first = () => 1;\n\n\nconst second = () => 2;', 0],
    ['const value = condition\n ? one : two;\nconst result = calculate();', 1],
  ];
  for (const [source, count] of cases) {
    assert.equal(boundaries(source, 'fixture.tsx').length, count, source);
  }
});

test('control flow keeps trailing and leading comments attached when formatting', () => {
  const source = 'work(); // trailing\n// leading\nif (ready) {}\n';
  assert.equal(format(source), 'work(); // trailing\n\n// leading\nif (ready) {}\n');
  assert.equal(boundaries('work();\n\n\nif (ready) {}\n').length, 0);
});

test('characterizes contextual grouping without judging semantic quality', () => {
  const cases = [
    ['validation and guard', 'const parsed = parse(input);\nif (!parsed.ok) { throw error; }', 0],
    [
      'cohesive setup and callback',
      'const fixture = setup();\nconst callback = () => fixture.run();',
      0,
    ],
    [
      'acquisition and cleanup scope',
      'const server = acquire();\ntry { work(server); } finally { server.close(); }',
      0,
    ],
    [
      'arrange act assert',
      'const input = makeInput();\nconst result = run(input);\nexpect(result).toBe(true);',
      0,
    ],
    [
      'attached return comment',
      'function run() {\n const result = calculate();\n // Explain result.\n return result;\n}',
      1,
    ],
  ];
  for (const [name, source, count] of cases) {
    assert.equal(boundaries(source).length, count, name);
  }
});

test('only groups guards and cleanup scopes with a referenced simple binding', () => {
  assert.equal(boundaries('const result = parse();\nif (!result.ok) throw error;').length, 0);
  assert.equal(boundaries('const result = parse();\nif (ready) work();').length, 1);
  assert.equal(
    boundaries('const server = acquire();\ntry { work(); } finally { server.close(); }').length,
    0,
  );
  assert.equal(
    boundaries('const server = acquire();\ntry { work(); } finally { cleanup(); }').length,
    1,
  );
  assert.equal(
    boundaries('const { server } = acquire();\ntry { work(); } finally { server.close(); }').length,
    1,
  );
  assert.equal(boundaries('const result = parse();\nif (other.result) work();').length, 1);
  assert.equal(
    boundaries('const result = parse();\nconst callback = () => other.run();').length,
    1,
  );
});

test('preserves comment attachment and program behavior when adding declaration and return gaps', () => {
  const source =
    'function run() {\n const result = 2; // computed\n // Explain result.\n return result;\n}\nconst output = run();\n';
  const fixed = format(source);
  assert.match(fixed, /result = 2; \/\/ computed\n\n \/\/ Explain result\.\n return result/);
  assert.equal(format(fixed), fixed);
  assert.equal(Function(`${source}; return output;`)(), Function(`${fixed}; return output;`)());
  assert.equal(
    boundaries('function run() {\n const value = 1;\n\n\n // explanation\n return value;\n}')
      .length,
    0,
  );
});

test('default selection reads tracked and unignored files from the working tree', (t) => {
  const cwd = createFixture(t);
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 10000 });
  assert.equal(git('init', '-q').status, 0);
  writeFileSync(path.join(cwd, '.gitignore'), 'ignored.ts\n');
  writeFileSync(path.join(cwd, 'tracked.ts'), 'const value = 1;\n');
  assert.equal(git('add', 'tracked.ts').status, 0);
  writeFileSync(path.join(cwd, 'tracked.ts'), 'const one = () => 1;\nconst two = () => 2;\n');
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
