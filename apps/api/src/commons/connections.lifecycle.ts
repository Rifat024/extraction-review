import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import type { ExtractionQueue } from '@lomi/queue';
import type Redis from 'ioredis';
import { EXTRACTION_QUEUE } from './commons.constants';
import { logger } from './logger';
import { REDIS_CLIENT } from './security/security.constants';

@Injectable()
export class ConnectionsLifecycle implements OnApplicationShutdown {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(EXTRACTION_QUEUE) private readonly queue: ExtractionQueue,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    try {
      await Promise.allSettled([this.queue.close(), this.redis.quit()]);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'closing redis connections failed');
    }
  }
}
