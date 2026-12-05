import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { boundaries, format } from './readability-core.mjs';

export function isApplicable(file, cwd = process.cwd()) {
  const normalized = file.replaceAll('\\', '/');
  const absolute = path.resolve(cwd, file);

  return (
    /\.[cm]?[jt]sx?$/.test(normalized) &&
    !/(^|\/)(node_modules|\.next(?:-e2e)?|dist|build|coverage|generated|vendor|migrations|\.notes|\.references)\//.test(
      normalized,
    ) &&
    !/\/apps\/[^/]+\/public\//.test(absolute.replaceAll('\\', '/')) &&
    !/\.min\.[^.]+$/.test(normalized)
  );
}

export function inspectFiles(
  files,
  {
    cwd = process.cwd(),
    write = false,
    verbose = false,
    log = (line) => process.stdout.write(`${line}\n`),
    readContent,
    displayFile = (file) => file,
  } = {},
) {
  if (readContent && write) {
    throw new Error('Cannot write content supplied by a reader.');
  }

  let inspected = 0;
  let violations = 0;
  let filesWithViolations = 0;
  let errors = 0;
  let operationalErrors = 0;
  let unfixed = 0;

  for (const file of [...new Set(files)]) {
    const absolute = path.resolve(cwd, file);
    const label = displayFile(file);

    if (!isApplicable(file, cwd)) {
      continue;
    }

    try {
      if (!readContent && !statSync(absolute).isFile()) {
        continue;
      }
    } catch (error) {
      if (error.code === 'ENOENT') {
        continue;
      }

      operationalErrors++;
      log(`${label}: readability/operational: ${error.message}`);
      continue;
    }

    inspected++;

    try {
      const text = readContent ? readContent(file) : readFileSync(absolute, 'utf8');
      const gaps = boundaries(text, file);
      violations += gaps.length;

      if (gaps.length) {
        filesWithViolations++;
      }

      if (write && gaps.length) {
        const fixed = format(text, file);
        if (fixed !== text) {
          writeFileSync(absolute, fixed);
        }

        const remaining = boundaries(fixed, file);
        if (remaining.length) {
          unfixed += remaining.length;
          log(
            `${label}: readability/unfixed: ${remaining.length} boundaries require manual correction.`,
          );
        }
      }

      if (verbose && !write) {
        for (const gap of gaps) {
          const before = text.slice(0, gap.end);
          const line = before.split('\n').length;
          const column = before.length - before.lastIndexOf('\n');
          const message = `Expected at least one blank line at this boundary${gap.fixable === false ? ' (manual correction required)' : '.'}`;

          log(`${label}:${line}:${column}: readability/function-spacing: ${message}`);
        }
      }
    } catch (error) {
      if (error instanceof SyntaxError) {
        errors++;
        log(
          `${label}:${error.line ?? 1}:${error.column ?? 1}: readability/parse: ${error.message}`,
        );
      } else {
        operationalErrors++;
        log(`${label}: readability/operational: ${error.message}`);
      }
    }
  }

  log(
    `Inspected ${inspected} source files; ${violations} readability violations in ${filesWithViolations} files${write ? `; ${unfixed} boundaries not fixed` : ''}; ${errors} parse errors; ${operationalErrors} operational errors.`,
  );

  if (violations && !write && !readContent) {
    log(
      'Autofix: node scripts/readability.mjs --write --files <paths...> (then run Prettier). Details: node scripts/readability.mjs --verbose',
    );
  }

  return {
    inspected,
    filesWithViolations,
    violations,
    errors,
    operationalErrors,
    unfixed,
  };
}

function main() {
  const args = process.argv.slice(2);
  const explicit = args.indexOf('--files');
  const options = explicit === -1 ? args : args.slice(0, explicit);

  if (
    options.some((arg) => !['--write', '--verbose'].includes(arg)) ||
    (explicit !== -1 && !args.slice(explicit + 1).length)
  ) {
    throw new Error('Usage: readability.mjs [--write] [--verbose] [--files paths...]');
  }

  const files =
    explicit === -1
      ? execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
          encoding: 'utf8',
        }).split('\0')
      : args.slice(explicit + 1);

  if (explicit !== -1) {
    for (const file of files) {
      let stat;

      try {
        stat = statSync(file);
      } catch {
        throw new Error(`Selected path does not exist: ${file}`);
      }

      if (stat.isDirectory()) {
        throw new Error(`Expected a TypeScript file, received directory: ${file}`);
      }
    }
  }

  const result = inspectFiles(files, {
    write: options.includes('--write'),
    verbose: options.includes('--verbose'),
  });

  process.exitCode =
    result.errors ||
    result.operationalErrors ||
    result.unfixed ||
    (!options.includes('--write') && result.violations)
      ? 1
      : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`readability/operational: ${error.message}\n`);
    process.exitCode = 1;
  }
}
