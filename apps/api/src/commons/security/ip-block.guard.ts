import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { API_CONFIG } from '../commons.constants';
import type { ApiConfig } from '../config';
import { logger } from '../logger';
import { logIpHeaders, resolveClientIp } from './client-ip';
import { apiError } from '../service-result';
import { IpBlockService } from './ip-block.service';

@Injectable()
export class IpBlockGuard implements CanActivate {
  constructor(
    private readonly ipBlockService: IpBlockService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      const request = context.switchToHttp().getRequest<Request>();
      if (this.config.security.logIpHeaders) logIpHeaders(request);
      const ip = resolveClientIp(request, this.config.security);
      if (!await this.ipBlockService.isBlocked(ip)) return true;
      logger.warn({ ip, path: request.path }, 'blocked ip rejected');
    } catch (err: any) {
      logger.error({ err: err?.message }, 'ip block guard failed; allowing request');
      return true;
    }
    throw apiError('IP_BLOCKED', 403);
  }
}
