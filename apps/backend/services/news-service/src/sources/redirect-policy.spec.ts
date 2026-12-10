import { expect, it } from 'vitest';

import { NewsSourceRegistry } from './news-source.registry';
import type { NewsSourceDefinition } from './news-sources';

const source: NewsSourceDefinition = {
  id: 'test',
  name: 'Test',
  language: 'en',
  category: null,
  region: 'global',
  feedUrl: 'https://feed.test/',
  enabled: false,
};

it('copies redirect host policy and rejects invalid definitions', () => {
  const redirectHosts = ['other.test'];
  const registry = new NewsSourceRegistry([{ ...source, redirectHosts }]);

  redirectHosts.push('attacker.test');

  expect(registry.find('test')?.redirectHosts).toEqual(['other.test']);
  expect(Object.isFrozen(registry.find('test')?.redirectHosts)).toBe(true);
  expect(
    () => new NewsSourceRegistry([{ ...source, redirectHosts: ['other.test:443'] }]),
  ).toThrow();
  expect(
    () => new NewsSourceRegistry([{ ...source, redirectHosts: ['other.test', 'other.test'] }]),
  ).toThrow();
});
