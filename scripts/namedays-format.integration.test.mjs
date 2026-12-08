import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';

const asset = 'apps/backend/services/calendar-service/src/namedays/data/namedays.hu.json';
const expectedHash = 'e142b570bee4c9d6d169eed3057f2c6acdcde6eaf3215e3063ac1b9e75e86dcc';
const acceptedAsset = readFileSync(resolve(asset));
const lintStaged = resolve('node_modules/lint-staged/bin/lint-staged.js');

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('lint-staged preserves the accepted nameday bytes and formats other JSON', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'namedays-staged-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const git = (...args) => execFileSync('git', args, { cwd: dir, timeout: 10000 });
  git('init', '-q');
  git('config', 'user.email', 'fixture@example.com');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.autocrlf', 'false');

  const manifest = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ 'lint-staged': manifest['lint-staged'] }),
  );
  const config = JSON.parse(readFileSync(resolve('.oxfmtrc.json'), 'utf8'));
  assert.ok(config.ignorePatterns.includes(asset));
  const writeConfig = (ignorePatterns) =>
    writeFileSync(join(dir, '.oxfmtrc.json'), JSON.stringify({ ...config, ignorePatterns }));
  writeConfig(config.ignorePatterns.filter((pattern) => pattern !== asset));
  writeFileSync(join(dir, 'unrelated.txt'), 'base\n');
  git('add', 'package.json', '.oxfmtrc.json', 'unrelated.txt');
  git('commit', '-qm', 'fixture');

  mkdirSync(dirname(join(dir, asset)), { recursive: true });
  writeFileSync(join(dir, asset), acceptedAsset);
  writeFileSync(join(dir, 'ordinary.json'), '{"answer":42}\n');
  writeFileSync(join(dir, 'unrelated.txt'), 'staged\n');
  git('add', asset, 'ordinary.json', 'unrelated.txt');
  writeFileSync(join(dir, 'unrelated.txt'), 'staged\nunstaged\n');

  const bin = resolve('node_modules/.bin');

  const runLintStaged = () =>
    spawnSync(process.execPath, [lintStaged, '--max-arg-length', '2048'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 30000,
      env: {
        ...process.env,
        PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`,
      },
    });

  const before = runLintStaged();

  assert.equal(before.status, 0, before.stderr + before.stdout);
  assert.notEqual(hash(git('show', `:${asset}`)), expectedHash);
  assert.equal(hash(git('show', `:${asset}`)), hash(readFileSync(join(dir, asset))));

  writeConfig(config.ignorePatterns);
  writeFileSync(join(dir, asset), acceptedAsset);
  writeFileSync(join(dir, 'ordinary.json'), '{"answer":42}\n');
  git('add', asset, 'ordinary.json');

  const result = runLintStaged();

  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.equal(hash(acceptedAsset), expectedHash);
  assert.equal(hash(git('show', `:${asset}`)), expectedHash);
  assert.equal(hash(readFileSync(join(dir, asset))), expectedHash);
  assert.equal(git('show', ':ordinary.json').toString(), '{ "answer": 42 }\n');
  assert.equal(git('show', ':unrelated.txt').toString(), 'staged\n');
  assert.equal(readFileSync(join(dir, 'unrelated.txt'), 'utf8'), 'staged\nunstaged\n');
});
