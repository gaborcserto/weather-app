import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module';
import { NewsSourceRegistry } from './news-source.registry';

it('registers the source registry in the News application', async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    expect(
      app
        .get(NewsSourceRegistry)
        .catalog()
        .map(({ id }) => id),
    ).toEqual(['444', 'dw-en', 'guardian-world']);
  } finally {
    await app.close();
  }
});
