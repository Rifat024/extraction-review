import type { FieldValueType, ReviewAction } from '@lomi/contracts';

export interface ReviewTarget {
  valueId: string;
  valueType: FieldValueType;
  isReviewable: boolean;
}

export interface NewReview {
  valueId: string;
  action: ReviewAction;
  correctedValue: string | null;
  note: string | null;
}
