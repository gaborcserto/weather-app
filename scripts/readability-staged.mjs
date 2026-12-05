import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';

import { inspectFiles, isApplicable } from './readability.mjs';

const maxOutput = 64 * 1024 * 1024;
const maxBlob = 8 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });

function git(cwd, args, input) {
  return execFileSync('git', args, {
    cwd,
    input,
    maxBuffer: maxOutput,
    timeout: 30000,
    windowsHide: true,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function snapshot(cwd) {
  const indexPath = decoder
    .decode(git(cwd, ['rev-parse', '--git-path', 'index']))
    .replace(/\r?\n$/, '');
  let index;

  try {
    index = readFileSync(path.resolve(cwd, indexPath));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }

  return {
    index,
    changed: git(cwd, [
      'diff',
      '--cached',
      '--name-only',
      '--no-renames',
      '--diff-filter=ACMRT',
      '-z',
      '--',
    ]),
    entries: git(cwd, ['ls-files', '--stage', '-z']),
  };
}

function records(buffer) {
  if (buffer.length && buffer.at(-1) !== 0) {
    throw new Error('Git returned an unterminated record.');
  }

  return decoder.decode(buffer).split('\0').filter(Boolean);
}

function select(snapshotData, cwd) {
  const entries = new Map();

  for (const record of records(snapshotData.entries)) {
    const match = /^(\d{6}) ([0-9a-f]{40,64}) ([0-3])\t([\s\S]+)$/.exec(record);

    if (!match) {
      throw new Error('Git returned an invalid index entry.');
    }

    const [, mode, oid, stage, file] = match;

    if (stage !== '0') {
      throw new Error(`Unresolved index entry: ${JSON.stringify(file)}`);
    }

    entries.set(file, { mode, oid });
  }

  const selected = [];

  for (const file of records(snapshotData.changed)) {
    if (!/\.[cm]?tsx?$/.test(file) || !isApplicable(file, cwd)) {
      continue;
    }

    const entry = entries.get(file);

    if (!entry || !['100644', '100755'].includes(entry.mode)) {
      throw new Error(`Missing or unsupported staged file: ${JSON.stringify(file)}`);
    }

    selected.push({ file, oid: entry.oid });
  }

  if (selected.length > 10000) {
    throw new Error('Staged file count exceeds the inspection limit.');
  }

  return selected;
}

function blobs(cwd, selected) {
  const ids = [...new Set(selected.map(({ oid }) => oid))];
  const contents = new Map();

  if (!ids.length) {
    return contents;
  }

  const output = git(cwd, ['cat-file', '--batch'], `${ids.join('\n')}\n`);
  let offset = 0;

  for (const oid of ids) {
    const end = output.indexOf(10, offset);
    const header = end < 0 ? '' : output.subarray(offset, end).toString('ascii');
    const match = /^([0-9a-f]{40,64}) blob (\d+)$/.exec(header);

    if (!match || match[1] !== oid || Number(match[2]) > maxBlob) {
      throw new Error(`Cannot retrieve staged blob ${oid}.`);
    }

    const size = Number(match[2]);
    const start = end + 1;
    const next = start + size;

    if (next >= output.length || output[next] !== 10) {
      throw new Error(`Incomplete staged blob ${oid}.`);
    }

    contents.set(oid, decoder.decode(output.subarray(start, next)));
    offset = next + 1;
  }

  if (offset !== output.length) {
    throw new Error('Unexpected output from Git blob retrieval.');
  }

  return contents;
}

export function verifyStaged({
  cwd = process.cwd(),
  log = (line) => process.stdout.write(`${line}\n`),
  beforeVerify,
} = {}) {
  try {
    const initial = snapshot(cwd);
    const selected = select(initial, cwd);
    const contents = blobs(cwd, selected);
    const byFile = new Map(selected.map(({ file, oid }) => [file, contents.get(oid)]));

    const result = inspectFiles([...byFile.keys()], {
      cwd,
      verbose: true,
      log,
      displayFile: (file) => JSON.stringify(file),
      readContent: (file) => byFile.get(file),
    });

    beforeVerify?.();
    const final = snapshot(cwd);

    if (
      !initial.changed.equals(final.changed) ||
      !initial.entries.equals(final.entries) ||
      (initial.index === undefined) !== (final.index === undefined) ||
      (initial.index && !initial.index.equals(final.index))
    ) {
      throw new Error('The Git index or staged selection changed during readability verification.');
    }

    return result.violations || result.errors || result.operationalErrors ? 1 : 0;
  } catch (error) {
    log(`readability/operational: ${error.message}`);

    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = verifyStaged();
}
