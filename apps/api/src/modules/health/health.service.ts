import { Injectable } from '@nestjs/common';
import { logger } from '../../commons/logger';
import { apiError } from '../../commons/service-result';
import { HealthRepository } from './health.repository';

@Injectable()
export class HealthService {
  constructor(private readonly repository: HealthRepository) {}

  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.repository.ping();
      return { status: 'ok' };
    } catch (err: any) {
      logger.error({ err: err?.message }, 'health check failed');
      throw apiError('UNHEALTHY', 503);
    }
  }
}
