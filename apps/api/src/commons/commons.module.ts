import { Global, Module } from '@nestjs/common';
import { createExtractionQueue } from '@lomi/queue';
import Redis from 'ioredis';
import { API_CONFIG, EXTRACTION_QUEUE } from './commons.constants';
import { loadConfig, type ApiConfig } from './config';
import { ConnectionsLifecycle } from './connections.lifecycle';
import { PrismaService } from './prisma.service';
import { REDIS_CLIENT } from './security/security.constants';

@Global()
@Module({
  providers: [
    PrismaService,
    ConnectionsLifecycle,
    { provide: API_CONFIG, useFactory: loadConfig },
    {
      provide: EXTRACTION_QUEUE,
      inject: [API_CONFIG],
      useFactory: (config: ApiConfig) => createExtractionQueue(config.redisUrl),
    },
    {
      provide: REDIS_CLIENT,
      inject: [API_CONFIG],
      useFactory: (config: ApiConfig) => new Redis(config.redisUrl, { maxRetriesPerRequest: 1 }),
    },
  ],
  exports: [PrismaService, API_CONFIG, EXTRACTION_QUEUE, REDIS_CLIENT],
})
export class CommonsModule {}
