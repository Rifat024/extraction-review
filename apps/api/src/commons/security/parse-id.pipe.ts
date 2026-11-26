import { Injectable, PipeTransform } from '@nestjs/common';
import { logger } from '../logger';
import { apiError } from '../service-result';
import { ID_PATTERN } from './security.constants';

@Injectable()
export class ParseIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    let valid = false;
    try {
      valid = typeof value === 'string' && ID_PATTERN.test(value);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'id validation failed');
    }
    if (!valid) throw apiError('ID_INVALID', 400);
    return value;
  }
}
