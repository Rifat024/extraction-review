import { Body, Controller, HttpCode, Param, Post, UsePipes } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { ValueView } from '@lomi/contracts';
import { toHttpError, unwrap } from '../../commons/service-result';
import { ParseIdPipe } from '../../commons/security/parse-id.pipe';
import { REVIEW_RATE_LIMIT } from '../../commons/security/security.constants';
import { apiValidationPipe } from '../../commons/validation.pipe';
import { ReviewValueDto } from './dto/values.dto';
import { ValuesService } from './values.service';

@Controller('values')
@UsePipes(apiValidationPipe)
export class ValuesController {
  constructor(private readonly valuesService: ValuesService) {}

  @Post(':id/review')
  @HttpCode(200)
  @Throttle({ default: { limit: REVIEW_RATE_LIMIT.maxRequests, ttl: REVIEW_RATE_LIMIT.windowMs } })
  async review(@Param('id', ParseIdPipe) id: string, @Body() dto: ReviewValueDto): Promise<ValueView> {
    try {
      return unwrap(await this.valuesService.review(id, dto));
    } catch (err: any) {
      throw toHttpError(err);
    }
  }
}
