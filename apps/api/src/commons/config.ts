import { join } from 'node:path';
import { IP_BAN_DEFAULTS, RATE_LIMIT_DEFAULTS } from './security/security.constants';
import type { SecurityConfig } from './security/security.interfaces';

export interface ApiConfig {
  databaseUrl: string;
  redisUrl: string;
  port: number;
  fixturesDir: string;
  corsOrigins: string[];
  uiDir: string | undefined;
  security: SecurityConfig;
}

function numberFromEnv(name: string, fallback: number): number {
  try {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
  } catch (err: any) {
    console.error('invalid numeric env value', name, err?.message);
    return fallback;
  }
}

export function loadConfig(): ApiConfig {
  try {
    const databaseUrl = process.env.DATABASE_URL;
    const redisUrl = process.env.REDIS_URL;
    if (!databaseUrl || !redisUrl) throw new Error('DATABASE_URL and REDIS_URL are required');
    return {
      databaseUrl,
      redisUrl,
      port: Number(process.env.PORT ?? 3000),
      fixturesDir: process.env.FIXTURES_DIR ?? join(__dirname, '../../../../fixtures'),
      uiDir: process.env.SERVE_UI_DIR || undefined,
      corsOrigins: (process.env.CORS_ORIGIN ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
      security: {
        rateLimitWindowMs: numberFromEnv('RATE_LIMIT_WINDOW_MS', RATE_LIMIT_DEFAULTS.windowMs),
        rateLimitMax: numberFromEnv('RATE_LIMIT_MAX', RATE_LIMIT_DEFAULTS.maxRequests),
        blockedIps: (process.env.BLOCKED_IPS ?? '').split(',').map((address) => address.trim()).filter(Boolean),
        banStrikes: numberFromEnv('IP_BAN_STRIKES', IP_BAN_DEFAULTS.strikes),
        banStrikeWindowMs: numberFromEnv('IP_BAN_STRIKE_WINDOW_MS', IP_BAN_DEFAULTS.strikeWindowMs),
        banMs: numberFromEnv('IP_BAN_MS', IP_BAN_DEFAULTS.banMs),
        trustProxy: process.env.TRUST_PROXY ?? 'loopback',
        clientIpHeader: process.env.CLIENT_IP_HEADER?.trim().toLowerCase() || undefined,
        logIpHeaders: process.env.LOG_IP_HEADERS === 'true',
      },
    };
  } catch (err: any) {
    console.error('api config invalid', err?.message);
    throw err;
  }
}
