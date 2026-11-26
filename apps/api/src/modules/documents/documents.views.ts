import { Prisma } from '@lomi/db';
import {
  DOCUMENT_TYPES,
  type DocumentType,
  type ExtractionUsageView,
  type FieldValueType,
  type PreviousValueView,
  type ProgressCounts,
  type ReviewView,
  type ValueView,
  type VersionSummary,
} from '@lomi/contracts';

export const REVIEW_INCLUDE = {
  carriedFromReview: { select: { value: { select: { version: { select: { versionNumber: true } } } } } },
} satisfies Prisma.ReviewInclude;

const LATEST_REVIEW = { orderBy: { createdAt: 'desc' }, take: 1, include: REVIEW_INCLUDE } as const;

export const VALUE_INCLUDE = {
  reviews: LATEST_REVIEW,
  previousValue: { include: { version: { select: { versionNumber: true } }, reviews: LATEST_REVIEW } },
} satisfies Prisma.ExtractedValueInclude;

export const VERSION_SUMMARY_SELECT = {
  id: true,
  versionNumber: true,
  status: true,
  failureReason: true,
  attempts: true,
  createdAt: true,
  updatedAt: true,
  baseVersion: { select: { versionNumber: true } },
  runs: {
    where: { outcome: 'succeeded' },
    orderBy: { startedAt: 'desc' },
    take: 1,
    select: { model: true, inputTokens: true, outputTokens: true, costUsd: true },
  },
} satisfies Prisma.DocumentVersionSelect;

type ReviewRow = Prisma.ReviewGetPayload<{ include: typeof REVIEW_INCLUDE }>;
type ValueRow = Prisma.ExtractedValueGetPayload<{ include: typeof VALUE_INCLUDE }>;
type VersionRow = Prisma.DocumentVersionGetPayload<{ select: typeof VERSION_SUMMARY_SELECT }>;

export function toReviewView(review: ReviewRow | undefined): ReviewView | null {
  try {
    if (!review) return null;
    return {
      id: review.id,
      action: review.action,
      correctedValue: review.correctedValue,
      note: review.note,
      carriedFromVersion: review.carriedFromReview?.value.version.versionNumber ?? null,
      createdAt: review.createdAt.toISOString(),
    };
  } catch (err: any) {
    throw new Error(`review view mapping failed: ${err?.message}`);
  }
}

export function effectiveValue(value: string | null, review: ReviewView | null): string | null {
  try {
    return review?.action === 'correct' ? review.correctedValue : value;
  } catch (err: any) {
    throw new Error(`effective value resolution failed: ${err?.message}`);
  }
}

export function toValueView(row: ValueRow): ValueView {
  try {
    const latestReview = toReviewView(row.reviews[0]);
    const previous: PreviousValueView | null = row.previousValue
      ? {
          versionNumber: row.previousValue.version.versionNumber,
          value: row.previousValue.value,
          evidence: row.previousValue.evidence,
          gapReason: row.previousValue.gapReason,
          reviewState: row.previousValue.reviewState,
          latestReview: toReviewView(row.previousValue.reviews[0]),
        }
      : null;
    return {
      id: row.id,
      field: row.fieldKey,
      valueType: row.valueType as FieldValueType,
      value: row.value,
      evidence: row.evidence,
      gapReason: row.gapReason,
      isGap: row.value === null,
      reviewState: row.reviewState,
      comparison: row.comparison,
      effectiveValue: effectiveValue(row.value, latestReview),
      latestReview,
      previous,
    };
  } catch (err: any) {
    throw new Error(`value view mapping failed: ${err?.message}`);
  }
}

function toUsageView(run: VersionRow['runs'][number] | undefined): ExtractionUsageView | null {
  try {
    if (!run) return null;
    return {
      model: run.model,
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      costUsd: run.costUsd === null ? null : Number(run.costUsd),
    };
  } catch (err: any) {
    throw new Error(`usage view mapping failed: ${err?.message}`);
  }
}

export function toVersionSummary(row: VersionRow): VersionSummary {
  try {
    return {
      id: row.id,
      versionNumber: row.versionNumber,
      status: row.status,
      failureReason: row.failureReason,
      attempts: row.attempts,
      baseVersionNumber: row.baseVersion?.versionNumber ?? null,
      extraction: toUsageView(row.runs[0]),
      createdAt: row.createdAt.toISOString(),
    };
  } catch (err: any) {
    throw new Error(`version view mapping failed: ${err?.message}`);
  }
}

export function emptyProgress(): ProgressCounts {
  try {
    return { pending: 0, approved: 0, corrected: 0, carriedOver: 0, total: 0 };
  } catch (err: any) {
    throw new Error(`progress initialization failed: ${err?.message}`);
  }
}

export function addToProgress(progress: ProgressCounts, reviewState: string, count: number): ProgressCounts {
  try {
    const key = reviewState === 'carried_over' ? 'carriedOver' : reviewState;
    if (key === 'pending' || key === 'approved' || key === 'corrected' || key === 'carriedOver') {
      progress[key] += count;
    }
    progress.total += count;
    return progress;
  } catch (err: any) {
    throw new Error(`progress aggregation failed: ${err?.message}`);
  }
}

export function asDocumentType(type: string): DocumentType {
  try {
    if (!DOCUMENT_TYPES.includes(type as DocumentType)) throw new Error(`unknown document type ${type}`);
    return type as DocumentType;
  } catch (err: any) {
    throw new Error(`document type mapping failed: ${err?.message}`);
  }
}
