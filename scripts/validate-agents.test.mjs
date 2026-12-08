import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { validateAgents } from './validate-agents.mjs';

async function writeRegistry(root, names) {
  await mkdir(path.join(root, 'docs'), { recursive: true });
  const rows = names
    .map(
      (name) =>
        `| ${name} | [SKILL.md](../.agents/skills/${name}/SKILL.md) | Applicable | Responsibility |`,
    )
    .join('\n');
  await writeFile(
    path.join(root, 'docs', 'agent-skills.md'),
    `## Skill registry\n| Skill | Entrypoint | Applicability | Responsibility |\n| --- | --- | --- | --- |\n${rows}\n`,
  );
}

test('validates agent instructions and skill metadata', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const skill = path.join(root, '.agents', 'skills', 'example');
  await mkdir(skill, { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeRegistry(root, [path.basename(skill)]);
  await writeFile(
    path.join(skill, 'SKILL.md'),
    '---\nname: example\ndescription: |\n  Example.\n---\n',
  );

  assert.deepEqual(await validateAgents(root), []);

  await writeFile(path.join(skill, 'SKILL.md'), '---\nname: wrong\n---\n');
  const errors = await validateAgents(root);

  assert.ok(errors.some((error) => error.includes('invalid skill name')));
  assert.ok(errors.some((error) => error.includes('empty description')));
});

test('reports empty blocks, duplicate keys and literal directory name mismatches', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const skill = path.join(root, '.agents', 'skills', 'example.+');
  await mkdir(skill, { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeRegistry(root, [path.basename(skill)]);
  await writeFile(
    path.join(skill, 'SKILL.md'),
    '---\nname: exampleX\nname: exampleX\ndescription: |\n  \n---\n',
  );

  const errors = await validateAgents(root);

  assert.ok(errors.some((error) => error.includes('duplicate metadata key')));
  assert.ok(errors.some((error) => error.includes('invalid skill name')));
  assert.ok(errors.some((error) => error.includes('empty description')));
});

test('accepts BOM and CRLF and reports missing required resources', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.ok(
    (await validateAgents(root)).some((error) => error.includes('missing required directory')),
  );

  const skill = path.join(root, '.agents', 'skills', 'example');
  await mkdir(skill, { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeRegistry(root, [path.basename(skill)]);

  assert.ok((await validateAgents(root)).some((error) => error.includes('missing required file')));

  await writeFile(
    path.join(skill, 'SKILL.md'),
    '\uFEFF---\r\nname: "example"\r\ndescription: >\r\n  A description.\r\n---\r\n',
  );

  assert.deepEqual(await validateAgents(root), []);
});

test('reports registry coverage, duplicate entries and invalid fields and paths', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const skill = path.join(root, '.agents', 'skills', 'example');
  await mkdir(skill, { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeFile(path.join(skill, 'SKILL.md'), '---\nname: example\ndescription: Example\n---\n');
  await writeRegistry(root, ['other', 'other']);
  await writeFile(
    path.join(root, 'docs', 'agent-skills.md'),
    '\n| bad | wrong | | responsibility |\n',
    { flag: 'a' },
  );

  const errors = await validateAgents(root);

  assert.ok(errors.some((error) => error.includes("missing registry entry for 'example'")));
  assert.ok(errors.some((error) => error.includes("duplicate registry entry 'other'")));
  assert.ok(errors.some((error) => error.includes("'other' has no installed")));
  assert.ok(errors.some((error) => error.includes('missing required fields')));
});

test('checks nested local references and ignores examples and external links', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const skill = path.join(root, '.agents', 'skills', 'example');
  await mkdir(path.join(skill, 'references', 'nested'), { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeRegistry(root, ['example']);
  await writeFile(
    path.join(skill, 'SKILL.md'),
    '---\nname: example\ndescription: Example\n---\n[reference](references/nested/guide.md#topic)\n',
  );
  await writeFile(
    path.join(skill, 'references', 'nested', 'guide.md'),
    '[missing](../missing.md)\n[external](https://example.com)\n`[example](absent.md)`\n```md\n[example](absent.md)\n```\n',
  );

  const errors = await validateAgents(root);

  assert.equal(errors.filter((error) => error.includes('broken local reference')).length, 1);
  assert.ok(errors.some((error) => error.includes('nested') && error.includes('../missing.md')));
});

test('reports malformed frontmatter and incorrect registry entrypoint', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const skill = path.join(root, '.agents', 'skills', 'example');
  await mkdir(skill, { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeRegistry(root, ['example']);
  await writeFile(
    path.join(root, 'docs', 'agent-skills.md'),
    '## Skill registry\n| example | [SKILL.md](../wrong.md) | Applicable | Responsibility |\n',
  );
  await writeFile(path.join(skill, 'SKILL.md'), 'name: example\n');

  const errors = await validateAgents(root);

  assert.ok(errors.some((error) => error.includes('malformed frontmatter')));
  assert.ok(errors.some((error) => error.includes('entrypoint must be')));
});

test('reports an empty skill collection', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, '.agents', 'skills'), { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeRegistry(root, []);

  const errors = await validateAgents(root);

  assert.ok(errors.some((error) => error.includes('no skill directories')));
});

test('does not follow symlinked skill directories or reference targets', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weather-agents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const skill = path.join(root, '.agents', 'skills', 'example');
  const outside = path.join(root, 'outside');
  await mkdir(skill, { recursive: true });
  await mkdir(outside);
  await writeFile(path.join(root, 'AGENTS.md'), 'Instructions');
  await writeRegistry(root, ['example']);
  await writeFile(
    path.join(skill, 'SKILL.md'),
    '---\nname: example\ndescription: Example\n---\n[ignored](linked/missing.md)\n',
  );

  try {
    await symlink(outside, path.join(skill, 'linked'), 'junction');
    await symlink(outside, path.join(root, '.agents', 'skills', 'linked'), 'junction');
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'ENOSYS') {
      t.skip('Directory symlinks are unavailable');

      return;
    }

    throw error;
  }

  assert.deepEqual(await validateAgents(root), []);
});
