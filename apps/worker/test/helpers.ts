import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DocumentType } from '@lomi/contracts';
import { ExtractionError, type ExtractionRequest, type Extractor, type LlmExtractionResult, type RawExtraction } from '@lomi/extraction';
import { createExtractionQueue } from '@lomi/queue';
import { PrismaService } from '../src/commons/prisma.service';
import { ExtractionRepository } from '../src/modules/extraction/extraction.repository';
import { ExtractionService } from '../src/modules/extraction/extraction.service';
import { ReconcilerService } from '../src/modules/extraction/reconciler.service';
import { TEST_REDIS_URL } from './global-setup';

const found = (value: string, evidence: string) => ({ value, evidence, gap_reason: null });

const INVOICE_V1: RawExtraction = {
  invoice_number: found('INV-2025-0847', 'Invoice Number: INV-2025-0847'),
  issue_date: found('2025-09-14', 'Issue Date: 2025-09-14'),
  due_date: found('2025-10-14', 'Due Date: 2025-10-14'),
  vendor_name: found('MERIDIAN OFFICE SUPPLIES LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
  total_amount: found('5230.29', 'Total Due: $5,230.29'),
};

const INVOICE_V2: RawExtraction = {
  invoice_number: found('INV-2025-0847', 'Invoice Number: INV-2025-0847'),
  issue_date: found('2025-09-14', 'Issue Date: 2025-09-14'),
  due_date: found('2025-11-13', 'Due Date: 2025-11-13'),
  vendor_name: found('Meridian Office Supplies LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
  total_amount: found('6126.45', 'Total Due: $6,126.45'),
};

/** Answers like a well-behaved model for the invoice fixtures, without network calls. */
export class FakeExtractor implements Extractor {
  calls = 0;
  failure: ExtractionError | null = null;
  delayMs = 0;

  async extract(request: ExtractionRequest): Promise<LlmExtractionResult> {
    this.calls += 1;
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failure) throw this.failure;
    const fields = request.documentText.includes('INVOICE (REVISED)') ? INVOICE_V2 : INVOICE_V1;
    return { model: 'fake', prompt: 'prompt', rawResponse: { fields }, fields, usage: { inputTokens: 900, outputTokens: 300, costUsd: 0.0096 } };
  }
}

export function fixtureBytes(fileName: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(readFileSync(join(__dirname, '../../../fixtures/documents', fileName)));
}

export function createHarness() {
  const prisma = new PrismaService();
  const extractor = new FakeExtractor();
  const repository = new ExtractionRepository(prisma);
  const limits = { dailyExtractionLimit: 1000 };
  const service = new ExtractionService(repository, extractor, limits);
  const queue = createExtractionQueue(TEST_REDIS_URL);
  const reconciler = new ReconcilerService(repository, queue);
  return { prisma, extractor, repository, service, queue, reconciler, limits };
}

export type Harness = ReturnType<typeof createHarness>;

export async function resetDatabase(harness: Harness): Promise<void> {
  await harness.prisma.$executeRawUnsafe(
    'TRUNCATE "Review", "ExtractedValue", "ExtractionRun", "DocumentVersion", "Document" CASCADE',
  );
  await harness.queue.obliterate({ force: true });
}

export async function createInvoice(harness: Harness, type: DocumentType = 'invoice'): Promise<{ documentId: string; versionId: string }> {
  const document = await harness.prisma.document.create({
    data: {
      type,
      title: 'Invoice',
      versions: { create: { versionNumber: 1, fileName: 'invoice-001.pdf', fileData: fixtureBytes('invoice-001.pdf') } },
    },
    select: { id: true, versions: { select: { id: true } } },
  });
  return { documentId: document.id, versionId: document.versions[0]?.id ?? '' };
}

export async function addVersion(harness: Harness, documentId: string, fileName: string): Promise<string> {
  const latest = await harness.prisma.documentVersion.findFirstOrThrow({ where: { documentId }, orderBy: { versionNumber: 'desc' } });
  await harness.prisma.documentVersion.updateMany({
    where: { documentId, status: { in: ['queued', 'extracting'] } },
    data: { status: 'superseded', leaseExpiresAt: null },
  });
  const version = await harness.prisma.documentVersion.create({
    data: { documentId, versionNumber: latest.versionNumber + 1, fileName, fileData: fixtureBytes(fileName) },
  });
  return version.id;
}
