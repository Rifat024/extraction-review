import { ValidationPipe, type ValidationError } from '@nestjs/common';
import { logger } from './logger';
import { apiError } from './service-result';

function firstConstraint(errors: ValidationError[]): string {
  try {
    for (const error of errors) {
      const constraint = Object.values(error.constraints ?? {})[0];
      if (constraint) return constraint;
      const nested = firstConstraint(error.children ?? []);
      if (nested !== 'VALIDATION_FAILED') return nested;
    }
    return 'VALIDATION_FAILED';
  } catch (err: any) {
    logger.error({ err: err?.message }, 'validation error mapping failed');
    return 'VALIDATION_FAILED';
  }
}

export const apiValidationPipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
  exceptionFactory: (errors) => apiError(firstConstraint(errors), 400),
});
