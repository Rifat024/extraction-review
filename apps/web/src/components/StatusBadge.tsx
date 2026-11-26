import type { ReviewState, VersionStatus } from '@lomi/contracts';
import { REVIEW_STATE_LABELS, STATUS_LABELS } from '../constants';

export function StatusBadge({ status }: { status: VersionStatus }) {
  return <span className={`badge status-${status}`}>{STATUS_LABELS[status]}</span>;
}

export function ReviewBadge({ state }: { state: ReviewState }) {
  return <span className={`badge review-${state}`}>{REVIEW_STATE_LABELS[state]}</span>;
}
