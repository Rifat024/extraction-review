import type { DocumentType, FieldDefinition, FieldValueType } from '@lomi/contracts';

export interface RawFieldResult {
  value: string | null;
  evidence: string | null;
  gap_reason: string | null;
}

export type RawExtraction = Record<string, RawFieldResult>;

export interface ExtractionRequest {
  documentType: DocumentType;
  fields: FieldDefinition[];
  documentText: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

export interface LlmExtractionResult {
  model: string;
  prompt: string;
  rawResponse: unknown;
  fields: RawExtraction;
  usage: TokenUsage;
}

export interface Extractor {
  extract(request: ExtractionRequest): Promise<LlmExtractionResult>;
}

export interface ValidatedValue {
  fieldKey: string;
  valueType: FieldValueType;
  value: string | null;
  evidence: string | null;
  gapReason: string | null;
}

export interface ComparableValue {
  value: string | null;
  evidence: string | null;
}

export type ExtractionErrorKind = 'parse' | 'llm_transient' | 'llm_permanent' | 'llm_output' | 'quota';
