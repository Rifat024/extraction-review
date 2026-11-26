import type { Request } from 'express';
import { logger } from '../logger';
import type { SecurityConfig } from './security.interfaces';

/**
 * The address used for rate limits and bans. Behind an edge that sets a dedicated client-IP
 * header (and overwrites any value the client sent), that header is authoritative; otherwise
 * Express resolves it from X-Forwarded-For through the configured trusted proxies.
 */
export function resolveClientIp(request: Request, security: SecurityConfig): string {
  try {
    if (security.clientIpHeader) {
      const value = request.headers[security.clientIpHeader];
      const first = (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim();
      if (first) return first;
    }
    return request.ip ?? '';
  } catch (err: any) {
    logger.error({ err: err?.message }, 'client ip resolution failed');
    return request.ip ?? '';
  }
}

export function logIpHeaders(request: Request): void {
  try {
    logger.info({
      ip: request.ip,
      forwardedFor: request.headers['x-forwarded-for'],
      trueClientIp: request.headers['true-client-ip'],
      cfConnectingIp: request.headers['cf-connecting-ip'],
      realIp: request.headers['x-real-ip'],
    }, 'client ip diagnostics');
  } catch (err: any) {
    logger.error({ err: err?.message }, 'client ip diagnostics failed');
  }
}
