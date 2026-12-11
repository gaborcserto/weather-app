import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { URL } from 'node:url';

import { applyEnvironment, devCommands, runDev } from './dev.mjs';

const rootFile = (name) => new URL(`../${name}`, import.meta.url);

async function readJson(name) {
  return JSON.parse(await readFile(rootFile(name), 'utf8'));
}

/** Variable names in a dotenv document, including commented-out examples such as `# NAME=value`. */
function documentedNames(document) {
  return [...document.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map(([, name]) => name);
}

function passesThrough(patterns, name) {
  return patterns.some((pattern) =>
    pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : pattern === name,
  );
}

async function temporaryDirectory(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'weather-dev-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  return directory;
}

test('adds .env values without overriding variables already set in the shell', () => {
  const env = { NEWS_IMAGES_ENABLED: 'false' };
  const document = [
    '# News images',
    'NEWS_IMAGES_ENABLED=true',
    'OPENAPI_ENABLED="true"',
    'NEWS_PORT=3004 # local',
  ].join('\n');

  const added = applyEnvironment(document, env);

  assert.deepEqual(added.toSorted(), ['NEWS_PORT', 'OPENAPI_ENABLED']);
  assert.deepEqual(env, {
    NEWS_IMAGES_ENABLED: 'false',
    OPENAPI_ENABLED: 'true',
    NEWS_PORT: '3004',
  });
});

test('runs every development command with the loaded .env values', async (t) => {
  const directory = await temporaryDirectory(t);
  const envFile = path.join(directory, '.env');
  const output = path.join(directory, 'seen.json');
  const record = `"${process.execPath}" -e "require('fs').appendFileSync(process.argv[1], process.env.NEWS_IMAGES_ENABLED + '\\n')" "${output}"`;
  const messages = [];
  await writeFile(envFile, 'NEWS_IMAGES_ENABLED=true\n');

  const code = await runDev({
    envFile,
    commands: [record, record],
    env: { ...process.env, NEWS_IMAGES_ENABLED: undefined },
    log: (text) => messages.push(text),
  });

  assert.equal(code, 0);
  assert.equal(await readFile(output, 'utf8'), 'true\ntrue\n');
  assert.match(messages[0] ?? '', /Loaded 1 setting\(s\) from \.env/);
});

test('stops after a failing command and continues without a .env file', async (t) => {
  const directory = await temporaryDirectory(t);
  const messages = [];
  const fail = `"${process.execPath}" -e "process.exit(3)"`;
  const unreachable = `"${process.execPath}" -e "process.exit(9)"`;

  const code = await runDev({
    envFile: path.join(directory, 'missing.env'),
    commands: [fail, unreachable],
    env: { ...process.env },
    log: (text) => messages.push(text),
  });

  assert.equal(code, 3);
  assert.deepEqual(messages, ['No .env file found; using the process environment only.']);
});

test('npm run dev loads .env before both Turborepo invocations', async () => {
  const { scripts } = await readJson('package.json');

  assert.equal(scripts.dev, 'node scripts/dev.mjs');
  assert.deepEqual(devCommands, ['turbo run dev:preflight', 'turbo run dev dev:status']);
});

test('Turborepo passes every documented setting to the services but PORT not to the frontend', async () => {
  const { tasks } = await readJson('turbo.json');
  const example = await readFile(rootFile('.env.example'), 'utf8');
  const names = documentedNames(example);
  const services = tasks.dev.passThroughEnv;

  assert.ok(names.includes('NEWS_IMAGES_ENABLED'));
  assert.deepEqual(
    names.filter((name) => !passesThrough(services, name)),
    [],
  );
  assert.deepEqual(tasks['web#dev'].passThroughEnv, []);
});
