import { Inject, Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type Redis from 'ioredis';
import { logger } from '../logger';
import { REDIS_CLIENT, REDIS_KEYS } from './security.constants';
import type { ThrottlerStorageRecord } from './security.interfaces';

const FIXED_WINDOW_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { hits, redis.call('PTTL', KEYS[1]) }
`;

/** Fixed-window counters in Redis, so every API replica enforces the same per-IP limit. */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async increment(key: string, ttl: number, limit: number, _blockDuration: number, throttlerName: string): Promise<ThrottlerStorageRecord> {
    try {
      const [hits, remainingMs] = (await this.redis.eval(
        FIXED_WINDOW_SCRIPT, 1, `${REDIS_KEYS.rateLimit}${throttlerName}:${key}`, ttl,
      )) as [number, number];
      const timeToExpire = Math.max(Math.ceil(remainingMs / 1000), 0);
      const isBlocked = hits > limit;
      return { totalHits: hits, timeToExpire, isBlocked, timeToBlockExpire: isBlocked ? timeToExpire : 0 };
    } catch (err: any) {
      logger.error({ err: err?.message }, 'rate limit store unavailable; allowing request');
      return { totalHits: 0, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 };
    }
  }
}
