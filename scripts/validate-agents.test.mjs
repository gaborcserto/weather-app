import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateAgents } from './validate-agents.mjs';

test('validates agent instructions and skill metadata', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const skill = path.join(root, '.agents', 'skills', 'example');
  await mkdir(skill, { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeFile(
    path.join(skill, 'SKILL.md'),
    '---\nname: example\ndescription: |\n  Example.\n---\n',
  );

  assert.deepEqual(await validateAgents(root), []);
  await writeFile(path.join(skill, 'SKILL.md'), '---\nname: wrong\n---\n');
  const errors = await validateAgents(root);
  assert.ok(errors.some((error) => error.includes('invalid skill name')));
  assert.ok(errors.some((error) => error.includes('missing description')));
});
