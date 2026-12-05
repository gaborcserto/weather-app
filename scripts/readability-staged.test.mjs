import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';

import { verifyStaged } from './readability-staged.mjs';

function fixture(t) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'staged-readability-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');

  return { cwd, git };
}

function write(cwd, file, text) {
  const absolute = path.join(cwd, file);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, text);
}

function check(cwd, beforeVerify) {
  const output = [];
  const status = verifyStaged({ cwd, beforeVerify, log: (line) => output.push(line) });

  return { status, output: output.join('\n') };
}

const good = 'function one() {}\n\nfunction two() {}\n';
const bad = 'function one() {}\nfunction two() {}\n';

test('inspects staged blobs in both partial staging directions without mutation', (t) => {
  const { cwd, git } = fixture(t);
  const file = 'részlet space.ts';
  write(cwd, file, good);
  git('add', '--', file);
  write(cwd, file, bad);
  const index = git('ls-files', '--stage');

  assert.equal(check(cwd).status, 0);
  assert.equal(readFileSync(path.join(cwd, file), 'utf8'), bad);
  assert.equal(git('ls-files', '--stage'), index);

  git('add', '--', file);
  write(cwd, file, good);
  const result = check(cwd);

  assert.equal(result.status, 1);
  assert.match(result.output, /readability\/function-spacing/);
  assert.doesNotMatch(result.output, /--write/);
  assert.equal(readFileSync(path.join(cwd, file), 'utf8'), good);
});

test('handles added, renamed, deleted and excluded paths with CRLF', (t) => {
  const { cwd, git } = fixture(t);
  write(cwd, 'old.ts', good);
  git('add', '--', 'old.ts');
  git('commit', '-qm', 'base');
  git('mv', 'old.ts', 'new name.ts');
  write(cwd, 'added.ts', good.replaceAll('\n', '\r\n'));
  write(cwd, 'vendor/bad.ts', bad);
  git('add', '--', 'added.ts', 'vendor/bad.ts');

  assert.equal(check(cwd).status, 0);

  write(cwd, 'new name.ts', bad);
  git('add', '--', 'new name.ts');

  assert.equal(check(cwd).status, 1);

  git('rm', '-q', '-f', '--', 'new name.ts');

  assert.equal(check(cwd).status, 0);
});

test('parse failures block while cohesive setup and empty selections pass', (t) => {
  const { cwd, git } = fixture(t);

  assert.equal(check(cwd).status, 0);

  write(
    cwd,
    'case.spec.ts',
    'const mock = jest.fn();\nmock.mockReturnValue(1);\nconst result = await setup();',
  );
  git('add', '--', 'case.spec.ts');
  const setup = check(cwd);

  assert.equal(setup.status, 0);
  assert.match(setup.output, /0 readability violations/);

  write(cwd, 'case.spec.ts', 'const = ;');
  git('add', '--', 'case.spec.ts');
  const invalid = check(cwd);

  assert.equal(invalid.status, 1);
  assert.match(invalid.output, /readability\/parse/);
});

test('fails closed when the index changes and on Git failures', (t) => {
  const { cwd, git } = fixture(t);
  write(cwd, 'case.ts', good);
  git('add', '--', 'case.ts');

  const result = check(cwd, () => {
    write(cwd, 'other.ts', good);
    git('add', '--', 'other.ts');
  });

  assert.equal(result.status, 1);
  assert.match(result.output, /readability\/operational:.*changed/);
  assert.equal(check(tmpdir()).status, 1);
});

test('rejects unresolved index entries without changing them', (t) => {
  const { cwd, git } = fixture(t);
  const oid = execFileSync('git', ['hash-object', '-w', '--stdin'], {
    cwd,
    input: good,
    encoding: 'utf8',
  }).trim();
  execFileSync('git', ['update-index', '--index-info'], {
    cwd,
    input: `100644 ${oid} 1\tconflict.ts\n100644 ${oid} 2\tconflict.ts\n`,
  });
  const initial = git('ls-files', '--stage');
  const result = check(cwd);

  assert.equal(result.status, 1);
  assert.match(result.output, /readability\/operational: Unresolved index entry/);
  assert.equal(git('ls-files', '--stage'), initial);
});

test('reports modified staged content independently of the working tree', (t) => {
  const { cwd, git } = fixture(t);
  write(cwd, 'modified.ts', good);
  git('add', '--', 'modified.ts');
  git('commit', '-qm', 'base');
  write(cwd, 'modified.ts', bad);
  git('add', '--', 'modified.ts');
  write(cwd, 'modified.ts', good);
  const result = check(cwd);

  assert.equal(result.status, 1);
  assert.match(result.output, /modified\.ts.*readability\/function-spacing/);
});

test('pre-commit runs each step in order and propagates failures', (t) => {
  const shell = process.platform === 'win32' ? 'C:/Program Files/Git/bin/sh.exe' : 'sh';

  if (process.platform === 'win32' && !existsSync(shell)) {
    t.skip('Git shell is unavailable');

    return;
  }

  const hook = readFileSync('.husky/pre-commit', 'utf8');
  const functions = `npx() { printf 'lint\\n'; [ "$FAIL" != lint ]; }
npm() { printf '%s\\n' "$2"; [ "$FAIL" != "$2" ]; }
`;

  for (const [failure, expected, status] of [
    ['', ['lint', 'readability:staged', 'check:staged'], 0],
    ['lint', ['lint'], 1],
    ['readability:staged', ['lint', 'readability:staged'], 1],
    ['check:staged', ['lint', 'readability:staged', 'check:staged'], 1],
  ]) {
    const result = spawnSync(shell, ['-c', functions + hook], {
      encoding: 'utf8',
      env: { ...process.env, FAIL: failure },
    });

    assert.equal(result.status, status, result.stderr);
    assert.deepEqual(result.stdout.trim().split(/\r?\n/), expected);
  }
});

test('missing staged blob fails as an operational error', (t) => {
  const { cwd, git } = fixture(t);
  write(cwd, 'missing.ts', good);
  git('add', '--', 'missing.ts');
  const oid = git('rev-parse', ':missing.ts').trim();
  rmSync(path.join(cwd, '.git', 'objects', oid.slice(0, 2), oid.slice(2)));
  const result = check(cwd);

  assert.equal(result.status, 1);
  assert.match(result.output, /readability\/operational/);
});

test('handles a filename containing a newline', { skip: process.platform === 'win32' }, (t) => {
  const { cwd, git } = fixture(t);
  const file = 'line\nbreak.ts';
  write(cwd, file, bad);
  git('add', '--', file);
  const result = check(cwd);

  assert.equal(result.status, 1);
  assert.match(result.output, /line\\nbreak\.ts.*readability\/function-spacing/);
});

test('ordinary control flow passes staged verification', (t) => {
  const { cwd, git } = fixture(t);
  write(cwd, 'hint.ts', 'work();\nif (ready) {}\n');
  git('add', '--', 'hint.ts');
  const result = check(cwd);

  assert.equal(result.status, 0);
  assert.match(result.output, /0 readability violations/);
});

test('detects index flag changes even when staged blobs remain the same', (t) => {
  const { cwd, git } = fixture(t);
  write(cwd, 'flag.ts', good);
  git('add', '--', 'flag.ts');
  const result = check(cwd, () => git('update-index', '--assume-unchanged', '--', 'flag.ts'));

  assert.equal(result.status, 1);
  assert.match(result.output, /readability\/operational:.*changed/);
});
