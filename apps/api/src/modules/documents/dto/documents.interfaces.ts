import type { DocumentType } from '@lomi/contracts';

export interface UploadedPdf {
  originalname: string;
  buffer: Buffer;
  size: number;
}

export interface NewDocumentInput {
  id?: string;
  type: DocumentType;
  title: string;
  fileName: string;
  fileData: Uint8Array<ArrayBuffer>;
}

export interface CreatedVersion {
  documentId: string;
  versionId: string;
  versionNumber: number;
}

export type RetryOutcome = { versionId: string } | 'DOCUMENT_NOT_FOUND' | 'NOT_RETRYABLE';
