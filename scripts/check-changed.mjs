import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { gitPaths, readWorkspacePackages, selectChecks } from './check-selection.mjs';

function parseArguments(args) {
  const options = { base: undefined, dryRun: false };

  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--dry-run') {
      options.dryRun = true;
      continue;
    }

    if (args[index] === '--base' && args[index + 1]) {
      options.base = args[index + 1];
      index += 1;
      continue;
    }

    throw new Error(`Unknown or incomplete option: ${args[index]}`);
  }

  return options;
}

function changedPaths(base) {
  const paths = [
    ...gitPaths(['diff', '--name-only', '--no-renames', '--diff-filter=ACMRD', '-z']),
    ...gitPaths(['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACMRD', '-z']),
    ...gitPaths(['ls-files', '--others', '--exclude-standard', '-z']),
  ];

  if (base) {
    execFileSync('git', ['rev-parse', '--verify', `${base}^{commit}`], { stdio: 'ignore' });
    paths.push(
      ...gitPaths([
        'diff',
        '--name-only',
        '--no-renames',
        '--diff-filter=ACMRD',
        '-z',
        `${base}...HEAD`,
      ]),
    );
  }

  return [...new Set(paths)];
}

export function describePlan(paths, selection) {
  if (selection.fullVerification) {
    return ['npm run check:all'];
  }

  const commands = [];

  if (selection.agents) {
    commands.push('npm run agents:validate');
  }
  if (selection.tooling) {
    commands.push('npm run tooling:test');
  }

  if (selection.filters.length > 0) {
    commands.push(`turbo run typecheck lint (${selection.filters.join(', ')})`);
    const testFilters = selection.filters.filter((name) => name !== 'web');

    if (testFilters.length > 0) {
      commands.push(`turbo run test (${testFilters.join(', ')})`);
    }
  }

  if (commands.length === 0) {
    commands.push('No verification commands (documentation-only changes).');
  }

  return commands;
}

function run() {
  const options = parseArguments(process.argv.slice(2));
  let paths;
  let selection;

  try {
    paths = changedPaths(options.base);
    selection = selectChecks(paths, readWorkspacePackages());
  } catch {
    if (options.dryRun) {
      process.stdout.write(`Full verification (selection uncertain): npm run check:all\n`);

      return;
    }

    execFileSync('npm', ['run', 'check:all'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    return;
  }

  const commands = describePlan(paths, selection);
  process.stdout.write(`Changed files: ${paths.length}\n${commands.join('\n')}\n`);

  if (options.dryRun) {
    return;
  }

  if (selection.fullVerification) {
    execFileSync('npm', ['run', 'check:all'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    return;
  }

  if (selection.agents) {
    execFileSync('npm', ['run', 'agents:validate'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
  }
  if (selection.tooling) {
    execFileSync('npm', ['run', 'tooling:test'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
  }
  if (selection.filters.length > 0) {
    const require = createRequire(import.meta.url);
    const turbo = require.resolve('turbo/bin/turbo');
    const filters = selection.filters.map((name) => '--filter=...' + name);
    execFileSync(process.execPath, [turbo, 'run', 'typecheck', 'lint', ...filters], {
      stdio: 'inherit',
    });
    const testFilters = selection.filters.filter((name) => name !== 'web');

    if (testFilters.length > 0) {
      execFileSync(
        process.execPath,
        [
          turbo,
          'run',
          'test',
          ...testFilters.map((name) => '--filter=...' + name),
          '--filter=!web',
        ],
        { stdio: 'inherit' },
      );
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
}
