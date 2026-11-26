import { Module } from '@nestjs/common';
import { AnthropicExtractor } from '@lomi/extraction';
import { createExtractionQueue } from '@lomi/queue';
import { loadConfig, type WorkerConfig } from '../../commons/config';
import { PrismaService } from '../../commons/prisma.service';
import { EXTRACTION_QUEUE, EXTRACTOR, WORKER_CONFIG } from './extraction.constants';
import { ExtractionProcessor } from './extraction.processor';
import { ExtractionRepository } from './extraction.repository';
import { ExtractionService } from './extraction.service';
import { ReconcilerService } from './reconciler.service';

@Module({
  providers: [
    PrismaService,
    ExtractionRepository,
    ExtractionService,
    ExtractionProcessor,
    ReconcilerService,
    { provide: WORKER_CONFIG, useFactory: loadConfig },
    {
      provide: EXTRACTOR,
      inject: [WORKER_CONFIG],
      useFactory: (config: WorkerConfig) => new AnthropicExtractor(config.anthropicApiKey, config.anthropicModel),
    },
    {
      provide: EXTRACTION_QUEUE,
      inject: [WORKER_CONFIG],
      useFactory: (config: WorkerConfig) => createExtractionQueue(config.redisUrl),
    },
  ],
})
export class ExtractionModule {}
