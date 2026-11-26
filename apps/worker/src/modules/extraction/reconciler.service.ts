import { Inject, Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { enqueueExtraction, type ExtractionQueue } from '@lomi/queue';
import { logger } from '../../commons/logger';
import { EXTRACTION_QUEUE, RECONCILER } from './extraction.constants';
import { ExtractionRepository } from './extraction.repository';

/**
 * Postgres is the record of what still needs extracting; Redis only carries the work. This
 * re-enqueues anything Postgres says is unfinished and unowned, which recovers from crashed
 * workers, failed enqueues after an upload, and a flushed Redis.
 */
@Injectable()
export class ReconcilerService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly repository: ExtractionRepository,
    @Inject(EXTRACTION_QUEUE) private readonly queue: ExtractionQueue,
  ) {}

  onApplicationBootstrap(): void {
    try {
      void this.reconcile();
      this.timer = setInterval(() => void this.reconcile(), RECONCILER.intervalMs);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'reconciler start failed');
      throw err;
    }
  }

  onModuleDestroy(): void {
    try {
      if (this.timer) clearInterval(this.timer);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'reconciler stop failed');
    }
  }

  async reconcile(): Promise<number> {
    try {
      return this.running ? 0 : await this.reconcilePass();
    } catch (err: any) {
      logger.error({ err: err?.message }, 'reconcile failed');
      return 0;
    }
  }

  private async reconcilePass(): Promise<number> {
    try {
      this.running = true;
      const versionIds = await this.repository.findRecoverable();
      for (const versionId of versionIds) {
        await enqueueExtraction(this.queue, versionId);
      }
      if (versionIds.length > 0) logger.info({ count: versionIds.length }, 'reconciler re-enqueued versions');
      return versionIds.length;
    } catch (err: any) {
      logger.error({ err: err?.message }, 'reconcile pass failed');
      return 0;
    } finally {
      this.running = false;
    }
  }
}
