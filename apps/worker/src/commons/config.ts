export interface WorkerConfig {
  databaseUrl: string;
  redisUrl: string;
  anthropicApiKey: string | undefined;
  anthropicModel: string | undefined;
  concurrency: number;
}

export function loadConfig(): WorkerConfig {
  try {
    const databaseUrl = process.env.DATABASE_URL;
    const redisUrl = process.env.REDIS_URL;
    if (!databaseUrl || !redisUrl) throw new Error('DATABASE_URL and REDIS_URL are required');
    return {
      databaseUrl,
      redisUrl,
      anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
      anthropicModel: process.env.ANTHROPIC_MODEL || undefined,
      concurrency: Number(process.env.WORKER_CONCURRENCY ?? 3),
    };
  } catch (err: any) {
    console.error('worker config invalid', err?.message);
    throw err;
  }
}
