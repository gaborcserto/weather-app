import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export function selectChecks(paths, packages) {
  const agents = paths.some(
    (file) =>
      /(^|\/)AGENTS\.md$/.test(file) ||
      /^(docs\/agent-skills\.md|\.agents\/|scripts\/validate-agents(?:\.test)?\.mjs)/.test(file),
  );
  const tooling = paths.some(
    (file) => /^scripts\/.+\.(?:mjs|js|cjs)$/.test(file) || /^package(?:-lock)?\.json$/.test(file),
  );
  const rootConfiguration = paths.some((file) =>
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
  const workspaceManifestChanged = relevant.some((file) => file.endsWith('/package.json'));
  const knownRootPath = (file) =>
    /^(docs\/|\.agents\/|\.notes\/|\.references\/|scripts\/|README\.md$|AGENTS\.md$)/.test(file) ||
    /^package\.json$/.test(file);
  const unknownPath = paths.some(
    (file) => !/^(apps\/|packages\/)/.test(file) && !knownRootPath(file),
  );
  const fullVerification = rootConfiguration || unknown || workspaceManifestChanged || unknownPath;
  const filters = fullVerification
    ? entries.map(([, value]) => value.name)
    : selected.map(([, value]) => value.name);

  return { agents, tooling, filters: [...new Set(filters)], fullVerification };
}

export function readWorkspacePackages() {
  return JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
}

export function gitPaths(args) {
  return execFileSync('git', args, { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
    .map((file) => file.replaceAll('\\', '/'));
}
