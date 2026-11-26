import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { logger } from '../logger';
import { apiError } from '../service-result';
import { IpBlockService } from './ip-block.service';

@Injectable()
export class IpBlockGuard implements CanActivate {
  constructor(private readonly ipBlockService: IpBlockService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      const request = context.switchToHttp().getRequest<Request>();
      if (!await this.ipBlockService.isBlocked(request.ip ?? '')) return true;
      logger.warn({ ip: request.ip, path: request.path }, 'blocked ip rejected');
    } catch (err: any) {
      logger.error({ err: err?.message }, 'ip block guard failed; allowing request');
      return true;
    }
    throw apiError('IP_BLOCKED', 403);
  }
}
