import { NestFactory } from '@nestjs/core';
import { afterEach, expect, it, vi } from 'vitest';

import { AppModule } from '../app.module';
import { NEWS_IMAGES_ENABLED } from './news-images.config';
import { NewsSourceRegistry } from './news-source.registry';
import { configuredNewsSources } from './news-sources';

afterEach(() => vi.unstubAllEnvs());

it('registers the source registry in the News application', async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    expect(
      app
        .get(NewsSourceRegistry)
        .catalog()
        .map(({ id }) => id)
        .sort(),
    ).toEqual(configuredNewsSources.map(({ id }) => id).sort());
  } finally {
    await app.close();
  }
});

it.each([
  [{ NODE_ENV: 'development', NEWS_IMAGES_ENABLED: undefined }, false],
  [{ NODE_ENV: 'production', NEWS_IMAGES_ENABLED: 'true' }, true],
  [{ NODE_ENV: 'development', NEWS_IMAGES_ENABLED: 'true' }, true],
  [{ NODE_ENV: 'development', NEWS_IMAGES_ENABLED: 'false' }, false],
])('provides the image flag for %o', async (environment, expected) => {
  for (const [name, value] of Object.entries(environment)) {
    vi.stubEnv(name, value);
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    expect(app.get(NEWS_IMAGES_ENABLED)).toBe(expected);
  } finally {
    await app.close();
  }
});

it('refuses to start with an invalid image flag', async () => {
  vi.stubEnv('NEWS_IMAGES_ENABLED', 'yes');

  await expect(
    NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false }),
  ).rejects.toThrow('NEWS_IMAGES_ENABLED must be true or false');
});
