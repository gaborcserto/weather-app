import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { boundaries, format } from './readability-core.mjs';

export function inspectFiles(
  files,
  {
    cwd = process.cwd(),
    write = false,
    verbose = false,
    log = (line) => process.stdout.write(`${line}\n`),
  } = {},
) {
  let inspected = 0;
  let violations = 0;
  let filesWithViolations = 0;
  let errors = 0;

  for (const file of [...new Set(files)]) {
    const normalized = file.replaceAll('\\', '/');
    const absolute = path.resolve(cwd, file);

    if (
      !/\.[cm]?[jt]sx?$/.test(normalized) ||
      /(^|\/)(node_modules|\.next(?:-e2e)?|dist|build|coverage|generated|vendor|migrations|\.notes|\.references)\//.test(
        normalized,
      ) ||
      /\/apps\/[^/]+\/public\//.test(absolute.replaceAll('\\', '/')) ||
      /\.min\.[^.]+$/.test(normalized)
    ) {
      continue;
    }

    try {
      if (!statSync(absolute).isFile()) {
        continue;
      }
    } catch (error) {
      if (error.code === 'ENOENT') {
        continue;
      }

      throw error;
    }

    inspected++;
    const text = readFileSync(absolute, 'utf8');

    try {
      const gaps = boundaries(text, file);
      violations += gaps.length;

      if (gaps.length) {
        filesWithViolations++;
      }

      if (write && gaps.length) {
        writeFileSync(absolute, format(text, file));
      } else if (verbose) {
        for (const gap of gaps) {
          const line = text.slice(0, gap.end).split('\n').length;
          log(
            `${file}:${line}: readability/spacing: Expected at least one blank line at this boundary. Run node scripts/readability.mjs --write --files "${file}" then Prettier.`,
          );
        }
      }
    } catch (error) {
      errors++;
      log(`${file}:${error.line ?? 1}:${error.column ?? 1}: readability/parse: ${error.message}`);
    }
  }

  log(
    `Inspected ${inspected} source files; ${violations} readability violations in ${filesWithViolations} files${write ? ' repaired' : ''}; ${errors} parse errors.`,
  );

  if (violations && !write) {
    log(
      'Autofix: node scripts/readability.mjs --write --files <paths...> (then run Prettier). Details: node scripts/readability.mjs --verbose',
    );
  }

  return { inspected, filesWithViolations, violations, errors };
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
  process.exitCode = result.errors || (!options.includes('--write') && result.violations) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
