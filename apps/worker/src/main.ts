import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { logger } from './commons/logger';
import { ExtractionModule } from './modules/extraction/extraction.module';

async function bootstrap(): Promise<void> {
  try {
    const app = await NestFactory.createApplicationContext(ExtractionModule, { logger: ['error', 'warn'] });
    app.enableShutdownHooks();
  } catch (err: any) {
    logger.error({ err: err?.message }, 'worker bootstrap failed');
    process.exit(1);
  }
}

void bootstrap();
