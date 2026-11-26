import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorBody } from '@lomi/contracts';
import { ERROR_MESSAGES } from './commons.constants';
import { logger } from './logger';

const STATUS_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'METHOD_NOT_ALLOWED',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'UNSUPPORTED_MEDIA_TYPE',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
};

/** Errors from Express middleware (body-parser, multer) carry an HTTP status but are not HttpExceptions. */
function clientErrorStatus(exception: unknown): number | null {
  try {
    const status = (exception as { status?: unknown; statusCode?: unknown } | null)?.status
      ?? (exception as { statusCode?: unknown } | null)?.statusCode;
    return typeof status === 'number' && status >= 400 && status < 500 ? status : null;
  } catch {
    return null;
  }
}

function hasCode(body: unknown): body is ApiErrorBody {
  return typeof body === 'object' && body !== null && typeof (body as Partial<ApiErrorBody>).code === 'string';
}

/** Every error leaves the API as `{ statusCode, code, message }`, with no stack traces. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    try {
      const response = host.switchToHttp().getResponse<Response>();
      if (response.headersSent) return;
      const body = this.toBody(exception);
      response.status(body.statusCode).json(body);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'exception filter failed');
    }
  }

  private toBody(exception: unknown): ApiErrorBody {
    try {
      if (exception instanceof HttpException) {
        const statusCode = exception.getStatus();
        const payload = exception.getResponse();
        if (hasCode(payload)) return { statusCode, code: payload.code, message: payload.message };
        const code = STATUS_CODES[statusCode] ?? (statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED');
        return { statusCode, code, message: exception.message };
      }
      const middlewareStatus = clientErrorStatus(exception);
      if (middlewareStatus !== null) {
        const code = STATUS_CODES[middlewareStatus] ?? 'REQUEST_FAILED';
        return { statusCode: middlewareStatus, code, message: ERROR_MESSAGES[code] ?? 'The request could not be processed.' };
      }
      logger.error({ err: exception instanceof Error ? exception.message : String(exception) }, 'unhandled exception');
    } catch (err: any) {
      logger.error({ err: err?.message }, 'exception mapping failed');
    }
    return { statusCode: 500, code: 'INTERNAL_ERROR', message: ERROR_MESSAGES.INTERNAL_ERROR ?? 'Something went wrong.' };
  }
}
