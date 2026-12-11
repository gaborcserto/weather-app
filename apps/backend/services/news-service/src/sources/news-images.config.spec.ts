import { describe, expect, it } from 'vitest';

import { newsImagesEnabled } from './news-images.config';

describe('newsImagesEnabled', () => {
  it('is disabled when unset', () => {
    expect(newsImagesEnabled({})).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('accepts %j', (value, expected) => {
    expect(newsImagesEnabled({ NEWS_IMAGES_ENABLED: value })).toBe(expected);
  });

  it.each(['development', 'production', 'test', undefined])(
    'does not depend on NODE_ENV=%s',
    (nodeEnvironment) => {
      expect(newsImagesEnabled({ NODE_ENV: nodeEnvironment })).toBe(false);
      expect(newsImagesEnabled({ NODE_ENV: nodeEnvironment, NEWS_IMAGES_ENABLED: 'true' })).toBe(
        true,
      );
    },
  );

  it.each(['', 'TRUE', 'True', '1', '0', 'yes', ' true', 'false ', 'strict', 'development'])(
    'rejects %j',
    (value) => {
      expect(() => newsImagesEnabled({ NEWS_IMAGES_ENABLED: value })).toThrow(
        'NEWS_IMAGES_ENABLED must be true or false',
      );
    },
  );
});
