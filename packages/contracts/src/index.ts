export const DOCUMENT_TYPES = ['invoice', 'lease', 'market_report'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const VERSION_STATUSES = ['queued', 'extracting', 'extracted', 'failed', 'superseded'] as const;
export type VersionStatus = (typeof VERSION_STATUSES)[number];

export const REVIEW_STATES = ['pending', 'approved', 'corrected', 'carried_over'] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

export const REVIEW_ACTIONS = ['approve', 'correct'] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

/** How a value compares with the same field in the version it was diffed against. */
export const COMPARISONS = ['first_version', 'unchanged', 'changed'] as const;
export type Comparison = (typeof COMPARISONS)[number];

export type FieldValueType = 'string' | 'date' | 'money' | 'number' | 'percent';

export interface FieldDefinition {
  field: string;
  type: FieldValueType;
}

export const EXPECTED_FIELDS: Record<DocumentType, FieldDefinition[]> = {
  invoice: [
    { field: 'invoice_number', type: 'string' },
    { field: 'issue_date', type: 'date' },
    { field: 'due_date', type: 'date' },
    { field: 'vendor_name', type: 'string' },
    { field: 'total_amount', type: 'money' },
  ],
  lease: [
    { field: 'tenant_name', type: 'string' },
    { field: 'monthly_rent', type: 'money' },
    { field: 'security_deposit', type: 'money' },
    { field: 'lease_start', type: 'date' },
    { field: 'term_months', type: 'number' },
  ],
  market_report: [
    { field: 'report_quarter', type: 'string' },
    { field: 'market_area', type: 'string' },
    { field: 'vacancy_rate', type: 'percent' },
    { field: 'average_rent_1br', type: 'money' },
    { field: 'year_over_year_rent_growth', type: 'percent' },
    { field: 'median_household_income', type: 'money' },
  ],
};

export interface ProgressCounts {
  pending: number;
  approved: number;
  corrected: number;
  carriedOver: number;
  total: number;
}

export interface ReviewView {
  id: string;
  action: ReviewAction;
  correctedValue: string | null;
  note: string | null;
  carriedFromVersion: number | null;
  createdAt: string;
}

export interface PreviousValueView {
  versionNumber: number;
  value: string | null;
  evidence: string | null;
  gapReason: string | null;
  reviewState: ReviewState;
  latestReview: ReviewView | null;
}

export interface ValueView {
  id: string;
  field: string;
  valueType: FieldValueType;
  value: string | null;
  evidence: string | null;
  gapReason: string | null;
  isGap: boolean;
  reviewState: ReviewState;
  comparison: Comparison;
  effectiveValue: string | null;
  latestReview: ReviewView | null;
  previous: PreviousValueView | null;
}

export interface ExtractionUsageView {
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
}

export interface VersionSummary {
  id: string;
  versionNumber: number;
  status: VersionStatus;
  failureReason: string | null;
  attempts: number;
  baseVersionNumber: number | null;
  extraction: ExtractionUsageView | null;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  type: DocumentType;
  title: string;
  status: VersionStatus;
  currentVersion: VersionSummary;
  progress: ProgressCounts;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentSummary {
  viewedVersion: VersionSummary;
  versions: VersionSummary[];
  values: ValueView[];
}

export interface VersionText {
  versionNumber: number;
  text: string | null;
}

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
}

export { normalizeValue } from './normalize';
