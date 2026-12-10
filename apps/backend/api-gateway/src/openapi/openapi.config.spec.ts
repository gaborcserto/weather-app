import { describe, expect, it } from 'vitest';

import { openApiEnabled } from './openapi.config';

describe('OpenAPI exposure configuration', () => {
  it('enables documentation by default outside production and disables it in production', () => {
    expect(openApiEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(openApiEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(openApiEnabled({})).toBe(true);
  });

  it('accepts explicit true and false values and rejects malformed configuration', () => {
    expect(openApiEnabled({ OPENAPI_ENABLED: 'true', NODE_ENV: 'production' })).toBe(true);
    expect(openApiEnabled({ OPENAPI_ENABLED: 'false' })).toBe(false);
    expect(() => openApiEnabled({ OPENAPI_ENABLED: 'yes' })).toThrow(
      'OPENAPI_ENABLED must be true or false',
    );
  });
});
