import { Queue, type ConnectionOptions } from 'bullmq';

export const EXTRACTION_QUEUE_NAME = 'extraction';

export interface ExtractionJobData {
  versionId: string;
}

export type ExtractionQueue = Queue<ExtractionJobData>;

export function redisConnection(redisUrl: string): ConnectionOptions {
  try {
    const url = new URL(redisUrl);
    return {
      host: url.hostname,
      port: Number(url.port || 6379),
      password: url.password || undefined,
      db: Number(url.pathname.slice(1)) || 0,
      maxRetriesPerRequest: null,
    };
  } catch (err: any) {
    throw new Error(`invalid REDIS_URL: ${err?.message}`);
  }
}

export function createExtractionQueue(redisUrl: string): ExtractionQueue {
  try {
    return new Queue<ExtractionJobData>(EXTRACTION_QUEUE_NAME, { connection: redisConnection(redisUrl) });
  } catch (err: any) {
    throw new Error(`extraction queue creation failed: ${err?.message}`);
  }
}

/**
 * The job id is the version id, so enqueueing the same version while a job for it is
 * still waiting or running is a no-op. Finished jobs are removed so the id can be reused
 * by a later retry or by the reconciler.
 */
export async function enqueueExtraction(queue: ExtractionQueue, versionId: string): Promise<void> {
  try {
    await queue.add('extract', { versionId }, { jobId: versionId, removeOnComplete: true, removeOnFail: true });
  } catch (err: any) {
    throw new Error(`enqueue failed for version ${versionId}: ${err?.message}`);
  }
}
