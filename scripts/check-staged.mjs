import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { gitPaths, readWorkspacePackages, selectChecks } from './check-selection.mjs';

export { selectChecks };

function run() {
  const paths = gitPaths([
    'diff',
    '--cached',
    '--name-only',
    '--no-renames',
    '--diff-filter=ACMRD',
    '-z',
  ]);
  const { agents, tooling, filters } = selectChecks(paths, readWorkspacePackages());

  if (agents) {
    execFileSync(process.execPath, ['scripts/validate-agents.mjs'], { stdio: 'inherit' });
  }

  if (tooling) {
    execFileSync('npm', ['run', 'tooling:test'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
  }

  if (filters.length === 0) {
    process.stdout.write('No application or package files selected; skipping workspace checks.\n');

    return;
  }

  const require = createRequire(import.meta.url);
  const turbo = require.resolve('turbo/bin/turbo');
  const args = ['run', 'typecheck', 'lint', ...filters.map((name) => '--filter=...' + name)];
  execFileSync(process.execPath, [turbo, ...args], { stdio: 'inherit' });
  const testFilters = filters.filter((name) => name !== 'web');

  if (testFilters.length > 0) {
    execFileSync(
      process.execPath,
      [
        turbo,
        'run',
        'test',
        ...[...testFilters.map((name) => '--filter=...' + name), '--filter=!web'],
      ],
      { stdio: 'inherit' },
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
}
