import assert from 'node:assert/strict';
import { test } from 'node:test';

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
  });
});

test('selects tooling tests and validation for validator changes', () => {
  assert.deepEqual(selectChecks(['scripts/validate-agents.mjs'], packages), {
    agents: true,
    tooling: true,
    filters: [],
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
