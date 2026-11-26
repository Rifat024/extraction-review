import type { DocumentType } from '@lomi/contracts';
import type { LlmExtractionResult, ValidatedValue } from '@lomi/extraction';

export interface ClaimedVersion {
  versionId: string;
  documentId: string;
  documentType: DocumentType;
  versionNumber: number;
  attempt: number;
  fileData: Uint8Array;
  parsedText: string | null;
}

export interface CommitInput {
  claim: ClaimedVersion;
  runId: string;
  parsedText: string;
  values: ValidatedValue[];
  llm: LlmExtractionResult;
}

export interface FailureInput {
  claim: ClaimedVersion;
  runId: string;
  message: string;
  retryable: boolean;
}

export type CommitOutcome = 'committed' | 'lost_claim';

export type RunResult = 'skipped' | CommitOutcome | 'failed' | 'requeued';
