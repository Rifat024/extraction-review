import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { API_CONFIG } from './commons/commons.constants';
import type { ApiConfig } from './commons/config';
import { logger } from './commons/logger';
import { installProcessHandlers } from './commons/process-handlers';
import { configureHttp } from './commons/security/http-hardening';

async function bootstrap(): Promise<void> {
  try {
    installProcessHandlers(logger);
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'], bodyParser: false });
    const config = app.get<ApiConfig>(API_CONFIG);
    configureHttp(app, config, helmet);
    app.enableShutdownHooks();
    await app.listen(config.port, '0.0.0.0');
    logger.info({ port: config.port }, 'api listening');
  } catch (err: any) {
    logger.error({ err: err?.message }, 'api bootstrap failed');
    process.exit(1);
  }
}

void bootstrap();
