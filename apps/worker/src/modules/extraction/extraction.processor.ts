import { Inject, Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Worker } from 'bullmq';
import { EXTRACTION_QUEUE_NAME, redisConnection, type ExtractionJobData } from '@lomi/queue';
import { logger } from '../../commons/logger';
import type { WorkerConfig } from '../../commons/config';
import { WORKER_CONFIG } from './extraction.constants';
import { ExtractionService } from './extraction.service';

@Injectable()
export class ExtractionProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private worker: Worker<ExtractionJobData> | null = null;

  constructor(
    private readonly extractionService: ExtractionService,
    @Inject(WORKER_CONFIG) private readonly config: WorkerConfig,
  ) {}

  onApplicationBootstrap(): void {
    try {
      this.worker = new Worker<ExtractionJobData>(
        EXTRACTION_QUEUE_NAME,
        async (job) => this.extractionService.runExtraction(job.data.versionId),
        { connection: redisConnection(this.config.redisUrl), concurrency: this.config.concurrency },
      );
      this.worker.on('error', (err) => logger.error({ err: err.message }, 'queue worker error'));
      this.worker.on('failed', (job, err) => logger.error({ versionId: job?.data.versionId, err: err.message }, 'extraction job failed; reconciler will retry'));
      logger.info({ concurrency: this.config.concurrency }, 'extraction worker started');
    } catch (err: any) {
      logger.error({ err: err?.message }, 'extraction worker start failed');
      throw err;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    try {
      await this.worker?.close();
    } catch (err: any) {
      logger.error({ err: err?.message }, 'extraction worker shutdown failed');
    }
  }
}
