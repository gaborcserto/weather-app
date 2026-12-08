import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export function selectChecks(paths, packages) {
  const agents = paths.some(
    (file) =>
      /(^|\/)AGENTS\.md$/.test(file) ||
      /^(docs\/agent-skills\.md|\.agents\/|scripts\/validate-agents(?:\.test)?\.mjs)/.test(file),
  );
  const tooling = paths.some(
    (file) => /^scripts\/.+\.(?:mjs|js|cjs)$/.test(file) || /^package(?:-lock)?\.json$/.test(file),
  );
  const allWorkspaces = paths.some((file) =>
    /^(package(?:-lock)?\.json|turbo\.json|\.oxlintrc\.json|tsconfig[^/]*\.json|eslint\.config\.[^/]+|packages\/eslint-config\/)/.test(
      file,
    ),
  );
  const relevant = paths.filter(
    (file) => /^(apps\/|packages\/)/.test(file) && !/(^|\/)AGENTS\.md$/.test(file),
  );
  const entries = Object.entries(packages).filter(
    ([location, value]) => /^(apps|packages)\//.test(location) && value.name,
  );
  const selected = entries.filter(([location]) =>
    relevant.some((file) => file.startsWith(location + '/')),
  );
  const unknown = relevant.some(
    (file) => !entries.some(([location]) => file.startsWith(location + '/')),
  );
  const manifestChanged = relevant.some((file) => file.endsWith('/package.json'));
  const workspaces = allWorkspaces || unknown || manifestChanged ? entries : selected;

  return { agents, tooling, filters: [...new Set(workspaces.map(([, value]) => value.name))] };
}

function run() {
  const paths = execFileSync(
    'git',
    ['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACMRD', '-z'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean)
    .map((file) => file.replaceAll('\\', '/'));
  const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
  const { agents, tooling, filters } = selectChecks(paths, packages);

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
