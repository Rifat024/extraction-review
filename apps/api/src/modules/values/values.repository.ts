import { Injectable } from '@nestjs/common';
import type { FieldValueType, ValueView } from '@lomi/contracts';
import { PrismaService } from '../../commons/prisma.service';
import { toValueView, VALUE_INCLUDE } from '../documents/documents.views';
import type { NewReview, ReviewTarget } from './dto/values.interfaces';

@Injectable()
export class ValuesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Only the current version of a document, once extracted, accepts reviews. */
  async findReviewTarget(valueId: string): Promise<ReviewTarget | null> {
    try {
      const value = await this.prisma.extractedValue.findUnique({
        where: { id: valueId },
        select: {
          id: true,
          valueType: true,
          version: {
            select: {
              status: true,
              versionNumber: true,
              document: { select: { versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { versionNumber: true } } } },
            },
          },
        },
      });
      if (!value) return null;
      const latestNumber = value.version.document.versions[0]?.versionNumber;
      return {
        valueId: value.id,
        valueType: value.valueType as FieldValueType,
        isReviewable: value.version.status === 'extracted' && value.version.versionNumber === latestNumber,
      };
    } catch (err: any) {
      throw new Error(`review target lookup failed: ${err?.message}`);
    }
  }

  async addReview(review: NewReview): Promise<ValueView> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        await transaction.review.create({ data: review });
        const updated = await transaction.extractedValue.update({
          where: { id: review.valueId },
          data: { reviewState: review.action === 'approve' ? 'approved' : 'corrected' },
          include: VALUE_INCLUDE,
        });
        return toValueView(updated);
      });
    } catch (err: any) {
      throw new Error(`review save failed: ${err?.message}`);
    }
  }
}
