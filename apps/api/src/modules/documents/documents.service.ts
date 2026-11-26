import { Inject, Injectable } from '@nestjs/common';
import type { DocumentDetail, DocumentSummary, ProgressCounts, VersionText } from '@lomi/contracts';
import { enqueueExtraction, type ExtractionQueue } from '@lomi/queue';
import { EXTRACTION_QUEUE } from '../../commons/commons.constants';
import { logger } from '../../commons/logger';
import { fail, ok, type ServiceResult } from '../../commons/service-result';
import { PDF_MAGIC } from './documents.constants';
import { DocumentsRepository } from './documents.repository';
import type { CreateDocumentDto } from './dto/documents.dto';
import type { NewDocumentInput, UploadedPdf } from './dto/documents.interfaces';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly repository: DocumentsRepository,
    @Inject(EXTRACTION_QUEUE) private readonly queue: ExtractionQueue,
  ) {}

  private validatePdf(file: UploadedPdf | undefined): string | null {
    try {
      if (!file || file.size === 0) return 'FILE_REQUIRED';
      return file.buffer.subarray(0, PDF_MAGIC.length).toString('latin1') === PDF_MAGIC ? null : 'FILE_NOT_PDF';
    } catch (err: any) {
      logger.error({ err: err?.message }, 'pdf validation failed');
      return 'FILE_NOT_PDF';
    }
  }

  /**
   * Postgres already records the version as queued, so a failed enqueue is logged rather
   * than surfaced: the worker's reconciler picks the version up on its next pass.
   */
  private async enqueue(versionId: string): Promise<void> {
    try {
      await enqueueExtraction(this.queue, versionId);
    } catch (err: any) {
      logger.error({ err: err?.message, versionId }, 'enqueue failed; reconciler will retry');
    }
  }

  private async summary(documentId: string): Promise<DocumentSummary> {
    try {
      const [summary] = await this.repository.listSummaries(documentId);
      if (!summary) throw new Error(`document ${documentId} disappeared after write`);
      return summary;
    } catch (err: any) {
      logger.error({ err: err?.message, documentId }, 'summary lookup failed');
      throw err;
    }
  }

  async createDocument(dto: CreateDocumentDto, file: UploadedPdf | undefined): Promise<ServiceResult<DocumentSummary>> {
    try {
      const invalid = this.validatePdf(file);
      if (invalid || !file) return fail(invalid ?? 'FILE_REQUIRED', 400);
      const created = await this.repository.createDocument({
        type: dto.type,
        title: dto.title?.trim() || file.originalname,
        fileName: file.originalname,
        fileData: new Uint8Array(file.buffer),
      });
      await this.enqueue(created.versionId);
      return ok(await this.summary(created.documentId));
    } catch (err: any) {
      logger.error({ err: err?.message }, 'document upload failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }

  async seedDocument(input: NewDocumentInput): Promise<ServiceResult<'created' | 'exists'>> {
    try {
      if (input.id && await this.repository.documentExists(input.id)) return ok('exists');
      const created = await this.repository.createDocument(input);
      await this.enqueue(created.versionId);
      return ok('created');
    } catch (err: any) {
      logger.error({ err: err?.message, documentId: input.id }, 'document seed failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }

  async createVersion(documentId: string, file: UploadedPdf | undefined): Promise<ServiceResult<DocumentSummary>> {
    try {
      const invalid = this.validatePdf(file);
      if (invalid || !file) return fail(invalid ?? 'FILE_REQUIRED', 400);
      if (!await this.repository.documentExists(documentId)) return fail('DOCUMENT_NOT_FOUND', 404);
      const created = await this.repository.createNextVersion(documentId, file.originalname, new Uint8Array(file.buffer));
      if (!created) return fail('CONCURRENT_UPLOAD', 409);
      await this.enqueue(created.versionId);
      return ok(await this.summary(documentId));
    } catch (err: any) {
      logger.error({ err: err?.message, documentId }, 'version upload failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }

  async listDocuments(): Promise<ServiceResult<DocumentSummary[]>> {
    try {
      return ok(await this.repository.listSummaries());
    } catch (err: any) {
      logger.error({ err: err?.message }, 'document list failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }

  async getDocument(documentId: string, versionNumber?: number): Promise<ServiceResult<DocumentDetail>> {
    try {
      const detail = await this.repository.getDetail(documentId, versionNumber);
      if (detail === 'DOCUMENT_NOT_FOUND' || detail === 'VERSION_NOT_FOUND') return fail(detail, 404);
      return ok(detail);
    } catch (err: any) {
      logger.error({ err: err?.message, documentId }, 'document detail failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }

  async getProgress(documentId: string): Promise<ServiceResult<ProgressCounts>> {
    try {
      const [summary] = await this.repository.listSummaries(documentId);
      return summary ? ok(summary.progress) : fail('DOCUMENT_NOT_FOUND', 404);
    } catch (err: any) {
      logger.error({ err: err?.message, documentId }, 'progress lookup failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }

  async getVersionText(documentId: string, versionNumber: number): Promise<ServiceResult<VersionText>> {
    try {
      const text = await this.repository.getVersionText(documentId, versionNumber);
      return text ? ok(text) : fail('VERSION_NOT_FOUND', 404);
    } catch (err: any) {
      logger.error({ err: err?.message, documentId }, 'version text lookup failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }

  async retry(documentId: string): Promise<ServiceResult<DocumentSummary>> {
    try {
      const outcome = await this.repository.markCurrentForRetry(documentId);
      if (outcome === 'DOCUMENT_NOT_FOUND') return fail(outcome, 404);
      if (outcome === 'NOT_RETRYABLE') return fail(outcome, 409);
      await this.enqueue(outcome.versionId);
      return ok(await this.summary(documentId));
    } catch (err: any) {
      logger.error({ err: err?.message, documentId }, 'retry failed');
      return fail('INTERNAL_ERROR', 500);
    }
  }
}
