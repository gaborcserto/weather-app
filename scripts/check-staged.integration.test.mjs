import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';

import { selectChecks } from './check-staged.mjs';

const lintStaged = resolve('node_modules/lint-staged/bin/lint-staged.js');

test('Git selection and lint-staged preserve partial staging and restore unstaged content', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'staged-gate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8', timeout: 10000 });

  git('init', '-q');
  git('config', 'user.email', 'fixture@example.com');
  git('config', 'user.name', 'Fixture');
  writeFileSync(join(dir, '.gitignore'), 'ignored.txt\n');
  writeFileSync(join(dir, 'sample.txt'), 'base\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  writeFileSync(join(dir, 'sample.txt'), 'staged\n');
  writeFileSync(join(dir, 'package-lock.json'), '{}\n');
  git('add', 'sample.txt', 'package-lock.json');
  writeFileSync(join(dir, 'sample.txt'), 'staged\nunstaged\n');
  writeFileSync(join(dir, 'untracked.txt'), 'untracked');
  writeFileSync(join(dir, 'ignored.txt'), 'ignored');
  const paths = git('diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACMRD', '-z')
    .split('\0')
    .filter(Boolean);

  assert.deepEqual(paths.sort(), ['package-lock.json', 'sample.txt']);
  assert.equal(git('show', ':sample.txt'), 'staged\n');
  assert.equal(readFileSync(join(dir, 'sample.txt'), 'utf8'), 'staged\nunstaged\n');

  writeFileSync(
    join(dir, 'lint-staged.config.mjs'),
    "export default { '*.txt': () => 'node -e \"process.exit(0)\"' };\n",
  );

  const result = spawnSync(process.execPath, [lintStaged, '--config', 'lint-staged.config.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 30000,
  });

  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.equal(git('show', ':sample.txt'), 'staged\n');
  assert.equal(readFileSync(join(dir, 'sample.txt'), 'utf8'), 'staged\nunstaged\n');
});

test('required agent validation failure stops the staged check', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'staged-failure-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8', timeout: 10000 });

  git('init', '-q');
  writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ packages: {} }));
  writeFileSync(join(dir, 'AGENTS.md'), 'staged instruction');
  git('add', 'AGENTS.md');

  const result = spawnSync(process.execPath, [resolve('scripts/check-staged.mjs')], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 10000,
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /validate-agents/);
  assert.equal(git('show', ':AGENTS.md'), 'staged instruction');
});

test('deleted and renamed staged paths and root configuration select required gates', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'staged-selection-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8', timeout: 10000 });

  git('init', '-q');
  git('config', 'user.email', 'fixture@example.com');
  git('config', 'user.name', 'Fixture');
  mkdirSync(join(dir, '.agents'), { recursive: true });
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  writeFileSync(join(dir, '.agents', 'old.md'), 'instruction');
  writeFileSync(join(dir, 'scripts', 'old.mjs'), 'tool');
  writeFileSync(join(dir, 'package-lock.json'), '{}');
  writeFileSync(join(dir, 'tsconfig.base.json'), '{}');
  git('add', '.');
  git('commit', '-qm', 'base');
  rmSync(join(dir, '.agents', 'old.md'));
  renameSync(join(dir, 'scripts', 'old.mjs'), join(dir, '.agents', 'renamed.md'));
  writeFileSync(join(dir, 'package-lock.json'), '{"changed":true}');
  writeFileSync(join(dir, 'tsconfig.base.json'), '{"changed":true}');
  git('add', '-A');
  const paths = git('diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACMRD', '-z')
    .split('\0')
    .filter(Boolean);

  assert.deepEqual(paths.sort(), [
    '.agents/old.md',
    '.agents/renamed.md',
    'package-lock.json',
    'scripts/old.mjs',
    'tsconfig.base.json',
  ]);

  const packages = {
    'apps/frontend': { name: 'web' },
    'packages/contracts': { name: 'contracts' },
  };

  assert.deepEqual(selectChecks(paths, packages), {
    agents: true,
    tooling: true,
    filters: ['web', 'contracts'],
    fullVerification: true,
  });
  assert.equal(selectChecks(['.agents/old.md'], packages).agents, true);
  assert.equal(selectChecks(['scripts/old.mjs'], packages).tooling, true);

  for (const path of ['package-lock.json', 'tsconfig.base.json']) {
    assert.deepEqual(selectChecks([path], packages).filters, ['web', 'contracts']);
  }
});

test('lint-staged restores index and working tree after a failing task', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'staged-restore-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const git = (...args) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8', timeout: 10000 });

  git('init', '-q');
  git('config', 'user.email', 'fixture@example.com');
  git('config', 'user.name', 'Fixture');
  writeFileSync(join(dir, 'sample.txt'), 'base\n');
  git('add', 'sample.txt');
  git('commit', '-qm', 'base');
  writeFileSync(join(dir, 'sample.txt'), 'staged\n');
  git('add', 'sample.txt');
  writeFileSync(join(dir, 'sample.txt'), 'staged\nunstaged\n');
  writeFileSync(
    join(dir, 'fail.cjs'),
    "require('node:fs').writeFileSync('sample.txt', 'modified by task\\n'); process.exit(1);\n",
  );
  writeFileSync(
    join(dir, 'lint-staged.config.mjs'),
    "export default { '*.txt': () => 'node fail.cjs' };\n",
  );

  const result = spawnSync(process.execPath, [lintStaged, '--config', 'lint-staged.config.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 30000,
  });

  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.equal(git('show', ':sample.txt'), 'staged\n');
  assert.equal(readFileSync(join(dir, 'sample.txt'), 'utf8'), 'staged\nunstaged\n');
});

test('working-tree diagnostics distinguish failures and hook invokes staged readability', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'staged-advisory-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runner = resolve('scripts/readability.mjs');

  const run = (...args) =>
    spawnSync(process.execPath, [runner, ...args], { cwd: dir, encoding: 'utf8', timeout: 10000 });

  writeFileSync(join(dir, 'spacing.ts'), 'function one() {}\nfunction two() {}\n');
  writeFileSync(join(dir, 'parse.ts'), 'const = ;\n');
  const spacing = run('--verbose', '--files', 'spacing.ts');

  assert.equal(spacing.status, 1);
  assert.match(spacing.stdout, /readability\/function-spacing/);
  assert.match(spacing.stdout, /0 parse errors/);

  const parse = run('--verbose', '--files', 'parse.ts');

  assert.equal(parse.status, 1);
  assert.match(parse.stdout, /readability\/parse/);

  const invocation = run('--unknown');

  assert.notEqual(invocation.status, 0);
  assert.match(invocation.stderr, /Usage:/);

  const missing = run('--files', 'missing.ts');

  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Selected path does not exist/);

  const hook = readFileSync(resolve('.husky/pre-commit'), 'utf8');

  assert.match(hook, /npm run readability:staged/);
  assert.deepEqual(selectChecks(['AGENTS.md'], {}).filters, []);
});

test('Turbo dependent filter includes consumers and excludes frontend from backend tests', () => {
  const turbo = resolve('node_modules/turbo/bin/turbo');

  const result = spawnSync(
    process.execPath,
    [turbo, 'run', 'test', '--filter=...@weather-news/contracts', '--filter=!web', '--dry=json'],
    { encoding: 'utf8', timeout: 30000 },
  );

  assert.equal(result.status, 0, result.stderr);

  const packages = JSON.parse(result.stdout).packages;

  assert.ok(packages.includes('@weather-news/contracts'));
  assert.ok(packages.includes('@weather-news/api-gateway'));
  assert.ok(!packages.includes('web'));
});
