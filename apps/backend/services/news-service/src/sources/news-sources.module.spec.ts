import { NestFactory } from '@nestjs/core';
import { expect, it } from 'vitest';

import { AppModule } from '../app.module';
import { NewsSourceRegistry } from './news-source.registry';
import { configuredNewsSources } from './news-sources';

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
