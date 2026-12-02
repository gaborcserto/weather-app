import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function validateAgents(base = root) {
  const errors = [];
  const agents = await readFile(path.join(base, 'AGENTS.md'), 'utf8');

  if (!agents.trim()) {
    errors.push('AGENTS.md is empty');
  }

  const skills = path.join(base, '.agents', 'skills');

  for (const entry of await readdir(skills, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }

    const filename = path.join(skills, entry.name, 'SKILL.md');
    let content;

    try {
      content = await readFile(filename, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }

      errors.push(`${entry.name}: missing SKILL.md`);
      continue;
    }

    const header = content
      .replace(/^\uFEFF/, '')
      .match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];

    if (!header || !new RegExp(`^name: ["']?${entry.name}["']?$`, 'm').test(header)) {
      errors.push(`${entry.name}: invalid skill name or frontmatter`);
    }

    if (!header || !/^description:\s*\S/m.test(header)) {
      errors.push(`${entry.name}: missing description`);
    }
  }

  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = await validateAgents();

  if (errors.length) {
    process.stderr.write(errors.join('\n') + '\n');
    process.exitCode = 1;
  } else {
    process.stdout.write('Agent instructions and skill metadata are valid.\n');
  }
}
