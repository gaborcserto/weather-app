import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const nest = path.join(root, 'node_modules', '@nestjs', 'cli', 'bin', 'nest.js');
const appParents = ['apps/backend', 'apps/backend/services'];
const run = promisify(execFile);

async function exists(file) {
  try {
    await stat(file);

    return true;
  } catch {
    return false;
  }
}

async function nestApps() {
  const apps = [];

  for (const parent of appParents) {
    for (const entry of await readdir(path.join(root, parent), { withFileTypes: true })) {
      const config = path.join(root, parent, entry.name, 'nest-cli.json');

      if (entry.isDirectory() && (await exists(config))) {
        apps.push({ name: `${parent}/${entry.name}`, config });
      }
    }
  }

  return apps;
}

/**
 * `nest start` runs dist/<sourceRoot>/main.js whenever that file exists, before dist/main.js.
 * Builds a minimal project with the app's Nest CLI configuration over a stale output tree.
 */
async function buildOverStaleOutput(app, t) {
  const project = await mkdtemp(path.join(root, '.nest-output-test-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  await mkdir(path.join(project, 'src'));
  await mkdir(path.join(project, 'dist', 'src'), { recursive: true });
  await copyFile(app.config, path.join(project, 'nest-cli.json'));
  await writeFile(path.join(project, 'src', 'main.ts'), 'export const current = true;\n');
  await writeFile(path.join(project, 'dist', 'src', 'main.js'), 'throw new Error("stale");\n');
  await writeFile(
    path.join(project, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { module: 'CommonJS', outDir: 'dist', rootDir: 'src', types: [] },
      include: ['src/**/*.ts'],
    }),
  );

  await run(process.execPath, [nest, 'build'], { cwd: project });

  return project;
}

const apps = await nestApps();

test('finds every Nest application', () => {
  assert.equal(apps.length, 5);
});

for (const app of apps) {
  test(`${app.name} replaces stale build output so nest start runs the current entry`, async (t) => {
    const project = await buildOverStaleOutput(app, t);

    assert.equal(await exists(path.join(project, 'dist', 'src', 'main.js')), false);
    assert.equal(await exists(path.join(project, 'dist', 'main.js')), true);
  });
}
