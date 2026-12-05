import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { serviceAddress } from '@weather-news/backend-common';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const address = serviceAddress('geocoding');

  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.TCP,
    options: address,
    logger: new ConsoleLogger({ json: true }),
  });

  app.enableShutdownHooks();
  await app.listen();
}

void bootstrap();
