import { HttpException } from '@nestjs/common';
import { ERROR_MESSAGES } from './commons.constants';
import { logger } from './logger';

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; code: string; status: number };

export function ok<T>(data: T): ServiceResult<T> {
  try {
    return { ok: true, data };
  } catch (err: any) {
    logger.error({ err: err?.message }, 'result construction failed');
    throw err;
  }
}

export function fail<T = never>(code: string, status: number): ServiceResult<T> {
  try {
    return { ok: false, code, status };
  } catch (err: any) {
    logger.error({ err: err?.message }, 'result construction failed');
    throw err;
  }
}

export function apiError(code: string, status: number): HttpException {
  try {
    return new HttpException({ statusCode: status, code, message: ERROR_MESSAGES[code] ?? code }, status);
  } catch (err: any) {
    logger.error({ err: err?.message }, 'api error construction failed');
    return new HttpException({ statusCode: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong.' }, 500);
  }
}

export function unwrap<T>(result: ServiceResult<T>): T {
  try {
    if (result.ok) return result.data;
  } catch (err: any) {
    logger.error({ err: err?.message }, 'result unwrap failed');
    throw apiError('INTERNAL_ERROR', 500);
  }
  throw apiError(result.code, result.status);
}

/** Keeps deliberate HTTP errors as they are and turns anything unexpected into a coded 500. */
export function toHttpError(err: unknown): HttpException {
  try {
    if (err instanceof HttpException) return err;
    logger.error({ err: err instanceof Error ? err.message : String(err) }, 'unhandled request error');
    return apiError('INTERNAL_ERROR', 500);
  } catch (mappingError: any) {
    logger.error({ err: mappingError?.message }, 'error mapping failed');
    return apiError('INTERNAL_ERROR', 500);
  }
}
