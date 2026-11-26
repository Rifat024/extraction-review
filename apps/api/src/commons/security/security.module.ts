import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import type Redis from 'ioredis';
import { API_CONFIG } from '../commons.constants';
import type { ApiConfig } from '../config';
import { AppThrottlerGuard } from './app-throttler.guard';
import { IpBlockGuard } from './ip-block.guard';
import { IpBlockService } from './ip-block.service';
import { RedisThrottlerStorage } from './redis-throttler.storage';
import { REDIS_CLIENT } from './security.constants';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [API_CONFIG, REDIS_CLIENT],
      useFactory: (config: ApiConfig, redis: Redis) => ({
        throttlers: [{ name: 'default', ttl: config.security.rateLimitWindowMs, limit: config.security.rateLimitMax }],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
  ],
  providers: [
    IpBlockService,
    { provide: APP_GUARD, useClass: IpBlockGuard },
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
  ],
})
export class SecurityModule {}
