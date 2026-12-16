import assert from 'node:assert/strict';
import { test } from 'node:test';

import { describePlan } from './check-changed.mjs';
import { selectChecks } from './check-staged.mjs';

const packages = {
  'apps/frontend': { name: 'web' },
  'apps/backend/api': { name: 'api' },
};

test('selects agent validation without workspace checks for instructions', () => {
  assert.deepEqual(selectChecks(['.agents/skills/example/SKILL.md'], packages), {
    agents: true,
    tooling: false,
    filters: [],
    fullVerification: false,
  });
});

test('selects tooling tests and validation for validator changes', () => {
  assert.deepEqual(selectChecks(['scripts/validate-agents.mjs'], packages), {
    agents: true,
    tooling: true,
    filters: [],
    fullVerification: false,
  });
});

test('selects affected workspaces and conservatively handles shared changes', () => {
  assert.deepEqual(selectChecks(['apps/backend/api/src/main.ts'], packages).filters, ['api']);

  for (const path of [
    'package-lock.json',
    'turbo.json',
    '.oxlintrc.json',
    'apps/backend/api/package.json',
    'apps/unknown/deleted.ts',
  ]) {
    assert.deepEqual(selectChecks([path], packages).filters, ['web', 'api']);
  }
});

test('changed-file selection keeps docs focused and includes package dependants', () => {
  assert.deepEqual(selectChecks(['docs/development.md'], packages), {
    agents: false,
    tooling: false,
    filters: [],
    fullVerification: false,
  });
  assert.deepEqual(selectChecks(['apps/frontend/src/app.ts'], packages).filters, ['web']);
  assert.deepEqual(
    selectChecks(['packages/contracts/src/index.ts'], {
      ...packages,
      'packages/contracts': { name: 'contracts' },
    }).filters,
    ['contracts'],
  );
});

test('unknown paths and workspace manifests request full verification', () => {
  assert.equal(selectChecks(['apps/unknown/file.ts'], packages).fullVerification, true);
  assert.equal(selectChecks(['apps/backend/api/package.json'], packages).fullVerification, true);
  assert.equal(selectChecks(['.github/workflows/ci.yml'], packages).fullVerification, true);
});

test('dry-run plans show docs, frontend and shared package verification', () => {
  const docs = selectChecks(['docs/agent-engineering.md'], packages);
  const frontend = selectChecks(['apps/frontend/src/app.ts'], packages);
  const sharedPackages = { ...packages, 'packages/contracts': { name: 'contracts' } };
  const shared = selectChecks(['packages/contracts/src/index.ts'], sharedPackages);

  assert.deepEqual(describePlan(['docs/agent-engineering.md'], docs), [
    'No verification commands (documentation-only changes).',
  ]);
  assert.deepEqual(describePlan(['apps/frontend/src/app.ts'], frontend), [
    'turbo run typecheck lint (web)',
  ]);
  assert.deepEqual(describePlan(['packages/contracts/src/index.ts'], shared), [
    'turbo run typecheck lint (contracts)',
    'turbo run test (contracts)',
  ]);
});
