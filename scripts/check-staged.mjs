import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import process from 'node:process';

const require = createRequire(import.meta.url);
const turbo = require.resolve('turbo/bin/turbo');

const staged = execFileSync(
  'git',
  ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean)
  .map((file) => file.replaceAll('\\', '/'));
const relevant = staged.filter((file) => /^(apps\/(frontend|backend\/)|packages\/)/.test(file));

if (relevant.length === 0) {
  process.stdout.write('No application or package files staged; skipping workspace checks.\n');
  process.exit(0);
}

const workspaces = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
const packages = Object.entries(workspaces).filter(
  ([location, value]) =>
    location && value.name && relevant.some((file) => file.startsWith(location + '/')),
);
const filters = [...new Set(packages.map(([, value]) => value.name))];

if (filters.length === 0) {
  process.stdout.write(
    'No changed workspace manifests found; staged formatting and linting completed.\n',
  );
  process.exit(0);
}

const args = ['run', 'typecheck', 'lint', ...filters.flatMap((name) => ['--filter=' + name])];
execFileSync(process.execPath, [turbo, ...args], { stdio: 'inherit' });
const testFilters = filters.filter((name) => name !== 'web');

if (testFilters.length > 0) {
  execFileSync(
    process.execPath,
    [turbo, 'run', 'test', ...testFilters.flatMap((name) => ['--filter=' + name])],
    { stdio: 'inherit' },
  );
}
