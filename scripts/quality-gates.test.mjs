import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const eslint = path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js');
const manifest = JSON.parse(
  await (await import('node:fs/promises')).readFile(path.join(root, 'package.json'), 'utf8'),
);
const command = manifest['lint-staged']['*.{js,cjs,mjs,ts,tsx,mts,cts}'][1].split(' ');

test('staged ESLint ignores excluded files and still fails for real errors', (t) => {
  const included = mkdtempSync(path.join(root, '.lint-test-'));
  const ignored = path.join(included, '.notes');
  t.after(() => rmSync(included, { recursive: true, force: true }));
  mkdirSync(ignored);
  const ignoredFile = path.join(ignored, 'broken.mjs');
  const includedFile = path.join(included, 'broken.mjs');
  writeFileSync(ignoredFile, 'invalid syntax @@@');
  writeFileSync(includedFile, 'missingVariable();\n');

  assert.equal(command[0], 'eslint');

  const check = (file) =>
    spawnSync(process.execPath, [eslint, ...command.slice(1), file], {
      cwd: root,
      encoding: 'utf8',
    });

  const ignoredResult = check(ignoredFile);

  assert.equal(ignoredResult.status, 0, ignoredResult.stderr);

  const includedResult = check(includedFile);

  assert.notEqual(includedResult.status, 0);
  assert.match(includedResult.stdout + includedResult.stderr, /missingVariable/);
});
