import { Injectable } from '@nestjs/common';
import { normalizeValue, type ValueView } from '@lomi/contracts';
import { logger } from '../../commons/logger';
import { fail, ok, type ServiceResult } from '../../commons/service-result';
import type { ReviewValueDto } from './dto/values.dto';
import { ValuesRepository } from './values.repository';

@Injectable()
export class ValuesService {
  constructor(private readonly repository: ValuesRepository) {}

  async review(valueId: string, dto: ReviewValueDto): Promise<ServiceResult<ValueView>> {
    try {
      const target = await this.repository.findReviewTarget(valueId);
      if (!target) return fail('VALUE_NOT_FOUND', 404);
      if (!target.isReviewable) return fail('VALUE_NOT_CURRENT', 409);
      let correctedValue: string | null = null;
      if (dto.action === 'correct') {
        if (!dto.value?.trim()) return fail('CORRECTION_VALUE_REQUIRED', 400);
        correctedValue = normalizeValue(target.valueType, dto.value);
        if (correctedValue === null) return fail('CORRECTION_VALUE_INVALID', 400);
      }
      const view = await this.repository.addReview({
        valueId,
        action: dto.action,
        correctedValue,
        note: dto.note?.trim() || null,
      });
      return ok(view);
    } catch (err: any) {
      logger.error({ err: err?.message, valueId }, 'review failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }
}
