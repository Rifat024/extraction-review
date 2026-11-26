import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request } from 'express';
import { logger } from '../logger';
import { apiError } from '../service-result';
import { IpBlockService } from './ip-block.service';

/** Rate limits per client IP and counts each violation toward a temporary ban. */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
    private readonly ipBlockService: IpBlockService,
  ) {
    super(options, storage, reflector);
  }

  protected override async throwThrottlingException(context: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    try {
      const request = context.switchToHttp().getRequest<Request>();
      logger.warn({ ip: request.ip, path: request.path, limit: detail.limit }, 'rate limit exceeded');
      await this.ipBlockService.recordStrike(request.ip ?? '');
    } catch (err: any) {
      logger.error({ err: err?.message }, 'rate limit strike handling failed');
    }
    throw apiError('RATE_LIMITED', 429);
  }
}
