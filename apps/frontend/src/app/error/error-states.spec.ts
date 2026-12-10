import { describe, expect, it } from 'vitest';

import { ERROR_STATES, errorKind } from './error-states';

describe('errorKind', () => {
  it.each([
    ['500', 'server'],
    ['server', 'server'],
    ['503', 'unavailable'],
    ['unavailable', 'unavailable'],
    ['unexpected', 'unexpected'],
    ['offline', 'offline'],
    ['403', 'not-found'],
    ['anything', 'not-found'],
    [null, 'not-found'],
  ] as const)('maps %s to %s', (value, kind) => {
    expect(errorKind(value)).toBe(kind);
  });
});

describe('error states', () => {
  it('keeps codes only for HTTP-style states, each with its middle zero replaced by artwork', () => {
    expect(ERROR_STATES['not-found'].code).toBe('404');
    expect(ERROR_STATES.server.code).toBe('500');
    expect(ERROR_STATES.unavailable.code).toBe('503');
    expect(ERROR_STATES.unexpected.code).toBeNull();
    expect(ERROR_STATES.offline.code).toBeNull();
  });

  it('separates a server failure from an unexpected application failure', () => {
    expect(ERROR_STATES.server.art).toEqual({ type: 'weather', icon: 'thunderstorms', face: null });
    expect(ERROR_STATES.unexpected.art).toEqual({
      type: 'weather',
      icon: 'cloudy',
      face: 'confused',
    });
  });

  it('offers retry for every recoverable state and only navigation home for a missing page', () => {
    const actions = Object.entries(ERROR_STATES).map(([kind, state]) => [
      kind,
      state.retry,
      state.home,
    ]);

    expect(actions).toEqual([
      ['not-found', false, true],
      ['server', true, true],
      ['unavailable', true, true],
      ['unexpected', true, true],
      ['offline', true, false],
    ]);
  });
});
