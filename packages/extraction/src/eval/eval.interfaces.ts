import type { DocumentType } from '@lomi/contracts';

export interface FieldScore {
  field: string;
  expected: string | null;
  actual: string | null;
  gapReason: string | null;
  correct: boolean;
  hallucinated: boolean;
}

export interface ExpectedDocument {
  type: DocumentType;
  values: Record<string, string | null>;
}

export type ExpectedValuesFile = Record<string, ExpectedDocument>;
