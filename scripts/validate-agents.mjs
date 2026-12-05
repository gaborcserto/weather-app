import { lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const upstreamSkills = new Set(['angular-developer', 'angular-new-app', 'modern-web-guidance']);

async function readRequired(filename, label, errors) {
  try {
    return await readFile(filename, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
      throw error;
    }

    errors.push(`${label}: missing required file`);

    return null;
  }
}

function validateMetadata(content, name, errors) {
  const header = content
    .replace(/^\uFEFF/, '')
    .match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];

  if (header === undefined) {
    errors.push(`${name}: missing or malformed frontmatter delimiters`);

    return;
  }

  const fields = new Map();
  const lines = header.split(/\r?\n/);
  const nestedKeys = new Set();
  let parent = '';

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];

    if (!line.trim() || /^\s*#/.test(line)) {
      continue;
    }

    const nested = line.match(/^[ \t]+([a-zA-Z][\w-]*):[ \t]*.*$/);

    if (nested) {
      if (parent !== 'metadata') {
        errors.push(`${name}: unexpected nested metadata at line ${index + 2}`);
      } else if (nestedKeys.has(nested[1])) {
        errors.push(`${name}: duplicate metadata key 'metadata.${nested[1]}'`);
      }

      nestedKeys.add(nested[1]);
      continue;
    }

    const field = line.match(/^([a-zA-Z][\w-]*):(?:[ \t]*(.*))?$/);

    if (!field) {
      errors.push(`${name}: malformed metadata at line ${index + 2}`);
      continue;
    }

    const [, key, raw = ''] = field;

    if (fields.has(key)) {
      errors.push(`${name}: duplicate metadata key '${key}'`);
    }

    let value = raw.trim();

    if (value.startsWith('#')) {
      value = '';
    }

    if (/^[|>][+-]?$/.test(value)) {
      const block = [];

      while (
        index + 1 < lines.length &&
        (/^[ \t]/.test(lines[index + 1]) || !lines[index + 1].trim())
      ) {
        block.push(lines[++index].trim());
      }

      value = block.join(' ').trim();
    } else if (value.startsWith("'") || value.startsWith('"')) {
      if (value.length < 2 || value.at(-1) !== value[0]) {
        errors.push(`${name}: malformed quoted value for '${key}'`);
        value = '';
      } else {
        value = value.slice(1, -1).trim();
      }
    }

    fields.set(key, value);
    parent = key === 'metadata' && !value ? key : '';
  }

  if (fields.get('name') !== name) {
    errors.push(`${name}: invalid skill name; expected '${name}'`);
  }

  if (!fields.get('description')?.trim()) {
    errors.push(`${name}: missing or empty description`);
  }
}

async function validateRegistry(base, directories, errors) {
  const registry = await readRequired(
    path.join(base, 'docs', 'agent-skills.md'),
    'docs/agent-skills.md',
    errors,
  );

  if (registry === null) {
    return;
  }

  const section = registry.split(/^## Skill registry\s*$/m)[1]?.split(/^## /m)[0];

  if (!section) {
    errors.push('docs/agent-skills.md: missing Skill registry section');

    return;
  }

  const names = new Set();

  for (const line of section.split(/\r?\n/)) {
    if (!line.startsWith('|')) {
      continue;
    }

    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());

    if (cells[0] === 'Skill' || /^[- :]+$/.test(cells[0] ?? '')) {
      continue;
    }

    if (cells.length !== 4 || cells.some((cell) => !cell)) {
      errors.push(`docs/agent-skills.md: registry row has missing required fields: ${line.trim()}`);
      continue;
    }

    const [name, entrypoint] = cells;

    if (names.has(name)) {
      errors.push(`docs/agent-skills.md: duplicate registry entry '${name}'`);
    }

    names.add(name);
    const expected = `../.agents/skills/${name}/SKILL.md`;

    if (entrypoint !== `[SKILL.md](${expected})`) {
      errors.push(`docs/agent-skills.md: '${name}' entrypoint must be [SKILL.md](${expected})`);
    }

    if (!directories.some((entry) => entry.name === name)) {
      errors.push(`docs/agent-skills.md: '${name}' has no installed skill directory`);
    }
  }

  for (const entry of directories) {
    if (!names.has(entry.name)) {
      errors.push(`docs/agent-skills.md: missing registry entry for '${entry.name}'`);
    }
  }
}

export async function validateAgents(base = root) {
  const errors = [];
  const agents = await readRequired(path.join(base, 'AGENTS.md'), 'AGENTS.md', errors);

  if (agents !== null && !agents.trim()) {
    errors.push('AGENTS.md is empty');
  }

  const skills = path.join(base, '.agents', 'skills');
  let entries;

  try {
    entries = await readdir(skills, { withFileTypes: true });
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
      throw error;
    }

    errors.push('.agents/skills: missing required directory');

    return errors;
  }

  const directories = entries.filter((entry) => entry.isDirectory());

  if (!directories.length) {
    errors.push('.agents/skills: no skill directories found');
  }

  for (const entry of directories) {
    const content = await readRequired(
      path.join(skills, entry.name, 'SKILL.md'),
      `${entry.name}/SKILL.md`,
      errors,
    );

    if (content !== null) {
      validateMetadata(content, entry.name, errors);
    }
  }

  await validateRegistry(base, directories, errors);
  await validateReferences(base, directories, errors);

  return errors;
}

async function collectMarkdown(directory) {
  const files = [];
  let entries;

  try {
    if ((await lstat(directory)).isSymbolicLink()) {
      return files;
    }

    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return files;
    }

    throw error;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }

    const filename = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectMarkdown(filename)));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(filename);
    }
  }

  return files;
}

async function isRegularPath(base, target) {
  const relative = path.relative(base, target);

  if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) {
    return null;
  }

  let current = base;

  for (const segment of relative.split(path.sep)) {
    current = path.join(current, segment);

    try {
      if ((await lstat(current)).isSymbolicLink()) {
        return null;
      }
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
        return false;
      }

      throw error;
    }
  }

  return true;
}

async function validateReferences(base, directories, errors) {
  const files = [path.join(base, 'AGENTS.md'), path.join(base, 'docs', 'agent-skills.md')];

  for (const entry of directories) {
    if (upstreamSkills.has(entry.name)) {
      continue;
    }

    const directory = path.join(base, '.agents', 'skills', entry.name);
    files.push(
      path.join(directory, 'SKILL.md'),
      ...(await collectMarkdown(path.join(directory, 'references'))),
    );
  }

  for (const filename of files) {
    let content;

    try {
      if ((await lstat(filename)).isSymbolicLink()) {
        continue;
      }

      content = await readFile(filename, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
        continue;
      }

      throw error;
    }

    const text = content
      .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*\r?$/gm, '')
      .replace(/^(?: {4}|\t).*$/gm, '')
      .replace(/`[^`\n]*`/g, '');

    for (const match of text.matchAll(/!?\[[^\]\n]*\]\(([^\s()]+)(?:\s+"[^"]*")?\)/g)) {
      const destination = match[1];

      if (
        /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(destination) ||
        /[{}<>$*\\]/.test(destination)
      ) {
        continue;
      }

      const targetPart = destination.split('#')[0].split('?')[0];

      if (!targetPart || /%/.test(targetPart)) {
        continue;
      }

      const target = path.resolve(path.dirname(filename), ...targetPart.split('/'));

      if ((await isRegularPath(base, target)) === false) {
        errors.push(`${path.relative(base, filename)}: broken local reference '${destination}'`);
      }
    }
  }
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
