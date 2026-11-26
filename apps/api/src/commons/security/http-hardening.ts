import type { NestExpressApplication } from '@nestjs/platform-express';
import type helmetFactory from 'helmet';
import type { ApiConfig } from '../config';
import { AllExceptionsFilter } from '../all-exceptions.filter';
import { logger } from '../logger';
import { JSON_BODY_LIMIT, STATIC_MAX_AGE } from './security.constants';

/**
 * Shared by the server entrypoint and the e2e tests so both run with the same hardening:
 * client IPs resolved through the trusted proxy only, security headers, bounded JSON bodies,
 * and one error format for every failure.
 */
export function configureHttp(app: NestExpressApplication, config: ApiConfig, helmet: typeof helmetFactory): void {
  try {
    const { trustProxy } = config.security;
    app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
    app.disable('x-powered-by');
    const crossOrigin = config.corsOrigins.length > 0;
    app.use(helmet({ crossOriginResourcePolicy: { policy: crossOrigin ? 'cross-origin' : 'same-origin' } }));
    app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
    app.useBodyParser('urlencoded', { limit: JSON_BODY_LIMIT, extended: false });
    app.useGlobalFilters(new AllExceptionsFilter());
    if (config.uiDir) app.useStaticAssets(config.uiDir, { index: 'index.html', maxAge: STATIC_MAX_AGE });
    if (crossOrigin) app.enableCors({ origin: config.corsOrigins, methods: ['GET', 'POST'] });
  } catch (err: any) {
    logger.error({ err: err?.message }, 'http hardening failed');
    throw err;
  }
}
