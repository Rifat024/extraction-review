import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { API_CONFIG } from '../commons.constants';
import type { ApiConfig } from '../config';
import { logger } from '../logger';
import { REDIS_CLIENT, REDIS_KEYS } from './security.constants';

const STRIKE_SCRIPT = `
local strikes = redis.call('INCR', KEYS[1])
if strikes == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
if strikes >= tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
`;

/**
 * Two kinds of block: a static denylist from configuration, and a temporary ban for any IP that
 * keeps hitting the rate limit. Bans live in Redis so they apply across API replicas. When Redis
 * is unavailable the check fails open; rate limiting and the denylist still apply.
 */
@Injectable()
export class IpBlockService {
  private readonly denylist: Set<string>;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {
    this.denylist = new Set(config.security.blockedIps.map((address) => this.normalize(address)));
  }

  normalize(address: string): string {
    try {
      return address.trim().replace(/^::ffff:/, '');
    } catch (err: any) {
      logger.error({ err: err?.message }, 'ip normalization failed');
      return address;
    }
  }

  async isBlocked(address: string): Promise<boolean> {
    try {
      const ip = this.normalize(address);
      if (this.denylist.has(ip)) return true;
      return (await this.redis.exists(`${REDIS_KEYS.ban}${ip}`)) === 1;
    } catch (err: any) {
      logger.error({ err: err?.message }, 'ip ban lookup failed; allowing request');
      return false;
    }
  }

  async recordStrike(address: string): Promise<void> {
    try {
      const ip = this.normalize(address);
      const { banStrikes, banStrikeWindowMs, banMs } = this.config.security;
      const banned = await this.redis.eval(
        STRIKE_SCRIPT, 2, `${REDIS_KEYS.strikes}${ip}`, `${REDIS_KEYS.ban}${ip}`, banStrikeWindowMs, banStrikes, banMs,
      );
      if (banned === 1) logger.warn({ ip, banMs }, 'ip temporarily banned after repeated rate-limit violations');
    } catch (err: any) {
      logger.error({ err: err?.message }, 'recording rate-limit strike failed');
    }
  }
}
