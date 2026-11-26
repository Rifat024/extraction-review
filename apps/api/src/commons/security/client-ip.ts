import { isIP } from 'node:net';
import type { Request } from 'express';
import { logger } from '../logger';
import type { SecurityConfig } from './security.interfaces';

/**
 * The address used for rate limits and bans. A configured client-IP header is honored only when
 * the direct peer is a trusted proxy (the same check Express applies to X-Forwarded-For) and the
 * value is a valid IP; otherwise Express's own resolution through the trusted proxies is used.
 */
function peerIsTrustedProxy(request: Request): boolean {
  try {
    const isTrusted = request.app.get('trust proxy fn') as ((address: string, hop: number) => boolean) | undefined;
    const peer = request.socket.remoteAddress;
    return Boolean(peer && isTrusted?.(peer, 0));
  } catch (err: any) {
    logger.error({ err: err?.message }, 'trusted proxy check failed');
    return false;
  }
}

export function resolveClientIp(request: Request, security: SecurityConfig): string {
  try {
    if (security.clientIpHeader && peerIsTrustedProxy(request)) {
      const value = request.headers[security.clientIpHeader];
      const candidate = (Array.isArray(value) ? value[0] : value)?.trim();
      if (candidate && isIP(candidate)) return candidate;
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
