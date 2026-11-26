import type { ReviewState, VersionStatus } from '@lomi/contracts';
import { IN_PROGRESS_STATUSES, REVIEW_STATE_LABELS, STATUS_LABELS } from '../constants';

export function StatusBadge({ status }: { status: VersionStatus }) {
  const working = IN_PROGRESS_STATUSES.includes(status);
  return (
    <span className={`badge status-${status}`}>
      {working && <span className="pulse" aria-hidden="true" />}
      {STATUS_LABELS[status]}
    </span>
  );
}

export function ReviewBadge({ state }: { state: ReviewState }) {
  return <span className={`badge review-${state}`}>{REVIEW_STATE_LABELS[state]}</span>;
}
