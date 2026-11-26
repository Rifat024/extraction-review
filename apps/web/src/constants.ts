import type { Comparison, DocumentType, ReviewState, VersionStatus } from '@lomi/contracts';

export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? '/api';
export const POLL_INTERVAL_MS = 2000;
export const QUEUE_HREF = '#/queue';
export const REPOSITORY_URL = 'https://github.com/Rifat024/extraction-review';

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  invoice: 'Invoice',
  lease: 'Lease',
  market_report: 'Market report',
};

export const STATUS_LABELS: Record<VersionStatus, string> = {
  queued: 'Queued',
  extracting: 'Extracting',
  extracted: 'Extracted',
  failed: 'Failed',
  superseded: 'Superseded',
};

export const REVIEW_STATE_LABELS: Record<ReviewState, string> = {
  pending: 'Needs review',
  approved: 'Approved',
  corrected: 'Corrected',
  carried_over: 'Carried over',
};

export const COMPARISON_LABELS: Record<Comparison, string> = {
  first_version: '',
  unchanged: 'Unchanged',
  changed: 'Changed',
};

export const IN_PROGRESS_STATUSES: VersionStatus[] = ['queued', 'extracting'];
