import { ExecutionContext, Inject, Injectable } from '@nestjs/common';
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
import { API_CONFIG } from '../commons.constants';
import type { ApiConfig } from '../config';
import { logger } from '../logger';
import { resolveClientIp } from './client-ip';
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
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {
    super(options, storage, reflector);
  }

  protected override async getTracker(request: Record<string, unknown>): Promise<string> {
    try {
      return resolveClientIp(request as unknown as Request, this.config.security);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'throttle tracker failed');
      return '';
    }
  }

  protected override async throwThrottlingException(context: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    try {
      const request = context.switchToHttp().getRequest<Request>();
      const ip = resolveClientIp(request, this.config.security);
      logger.warn({ ip, path: request.path, limit: detail.limit }, 'rate limit exceeded');
      await this.ipBlockService.recordStrike(ip);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'rate limit strike handling failed');
    }
    throw apiError('RATE_LIMITED', 429);
  }
}
