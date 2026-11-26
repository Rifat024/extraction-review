export interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

export interface SecurityConfig {
  rateLimitWindowMs: number;
  rateLimitMax: number;
  blockedIps: string[];
  banStrikes: number;
  banStrikeWindowMs: number;
  banMs: number;
  trustProxy: string;
  clientIpHeader: string | undefined;
  logIpHeaders: boolean;
}
