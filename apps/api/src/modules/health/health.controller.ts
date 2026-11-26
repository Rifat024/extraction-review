import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { toHttpError } from '../../commons/service-result';
import { HealthService } from './health.service';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  async check(): Promise<{ status: 'ok' }> {
    try {
      return await this.healthService.check();
    } catch (err: any) {
      throw toHttpError(err);
    }
  }
}
