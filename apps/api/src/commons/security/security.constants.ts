export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export const RATE_LIMIT_DEFAULTS = {
  windowMs: 60_000,
  maxRequests: 120,
} as const;

export const UPLOAD_RATE_LIMIT = {
  windowMs: 60_000,
  maxRequests: 10,
} as const;

export const REVIEW_RATE_LIMIT = {
  windowMs: 60_000,
  maxRequests: 60,
} as const;

export const IP_BAN_DEFAULTS = {
  strikes: 5,
  strikeWindowMs: 10 * 60_000,
  banMs: 15 * 60_000,
} as const;

export const REDIS_KEYS = {
  rateLimit: 'security:rate:',
  strikes: 'security:strikes:',
  ban: 'security:ban:',
} as const;

export const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export const JSON_BODY_LIMIT = '50kb';

export const STATIC_CACHE = {
  page: 'no-cache',
  hashedAsset: 'public, max-age=31536000, immutable',
} as const;
