import { Injectable } from '@nestjs/common';
import { Prisma } from '@lomi/db';
import type { DocumentType } from '@lomi/contracts';
import { compareWithBase } from '@lomi/extraction';
import { PrismaService } from '../../commons/prisma.service';
import { LEASE, RECONCILER, RETRY } from './extraction.constants';
import type { ClaimedVersion, CommitInput, CommitOutcome, FailureInput } from './dto/extraction.interfaces';

const leaseUntil = (durationMs: number) => new Date(Date.now() + durationMs);

@Injectable()
export class ExtractionRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Takes ownership of a version. The incremented attempt number is the fencing token every
   * later write must present, so a run that lost its lease can never overwrite a newer one.
   */
  async claim(versionId: string): Promise<ClaimedVersion | null> {
    try {
      const now = new Date();
      const claimed = await this.prisma.documentVersion.updateMany({
        where: {
          id: versionId,
          OR: [
            { status: 'queued', OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lt: now } }] },
            { status: 'extracting', leaseExpiresAt: { lt: now } },
          ],
        },
        data: { status: 'extracting', attempts: { increment: 1 }, leaseExpiresAt: leaseUntil(LEASE.durationMs) },
      });
      if (claimed.count === 0) return null;
      const version = await this.prisma.documentVersion.findUniqueOrThrow({
        where: { id: versionId },
        include: { document: { select: { type: true } } },
      });
      return {
        versionId: version.id,
        documentId: version.documentId,
        documentType: version.document.type as DocumentType,
        versionNumber: version.versionNumber,
        attempt: version.attempts,
        fileData: version.fileData,
        parsedText: version.parsedText,
      };
    } catch (err: any) {
      throw new Error(`claim failed for version ${versionId}: ${err?.message}`);
    }
  }

  async renewLease(claim: ClaimedVersion): Promise<boolean> {
    try {
      const renewed = await this.prisma.documentVersion.updateMany({
        where: { id: claim.versionId, status: 'extracting', attempts: claim.attempt },
        data: { leaseExpiresAt: leaseUntil(LEASE.durationMs) },
      });
      return renewed.count === 1;
    } catch (err: any) {
      throw new Error(`lease renewal failed for version ${claim.versionId}: ${err?.message}`);
    }
  }

  async startRun(claim: ClaimedVersion): Promise<string> {
    try {
      const run = await this.prisma.extractionRun.create({
        data: { versionId: claim.versionId, attempt: claim.attempt },
        select: { id: true },
      });
      return run.id;
    } catch (err: any) {
      throw new Error(`run start failed for version ${claim.versionId}: ${err?.message}`);
    }
  }

  async countRunsSince(since: Date): Promise<number> {
    try {
      return await this.prisma.extractionRun.count({ where: { startedAt: { gte: since } } });
    } catch (err: any) {
      throw new Error(`run count failed: ${err?.message}`);
    }
  }

  async saveParsedText(claim: ClaimedVersion, parsedText: string): Promise<void> {
    try {
      await this.prisma.documentVersion.updateMany({
        where: { id: claim.versionId, attempts: claim.attempt, parsedText: null },
        data: { parsedText },
      });
    } catch (err: any) {
      throw new Error(`saving parsed text failed for version ${claim.versionId}: ${err?.message}`);
    }
  }

  /**
   * Writes values, carry-over decisions and the final status in one transaction. The fenced
   * status update runs first and row-locks the version, so a superseded or reclaimed run
   * commits nothing.
   */
  async commitExtraction(input: CommitInput): Promise<CommitOutcome> {
    try {
      const { claim, runId, values, llm, parsedText } = input;
      return await this.prisma.$transaction(async (transaction) => {
        const base = await transaction.documentVersion.findFirst({
          where: { documentId: claim.documentId, versionNumber: { lt: claim.versionNumber }, status: 'extracted' },
          orderBy: { versionNumber: 'desc' },
          select: {
            id: true,
            values: { include: { reviews: { orderBy: { createdAt: 'desc' }, take: 1 } } },
          },
        });
        const finished = await transaction.documentVersion.updateMany({
          where: { id: claim.versionId, status: 'extracting', attempts: claim.attempt },
          data: { status: 'extracted', leaseExpiresAt: null, failureReason: null, baseVersionId: base?.id ?? null },
        });
        if (finished.count === 0) {
          await transaction.extractionRun.update({
            where: { id: runId },
            data: { outcome: 'discarded', finishedAt: new Date(), model: llm.model, prompt: llm.prompt, rawResponse: llm.rawResponse as Prisma.InputJsonValue, error: 'Version was superseded or reclaimed before commit' },
          });
          return 'lost_claim';
        }
        for (const value of values) {
          const baseValue = base?.values.find((candidate) => candidate.fieldKey === value.fieldKey) ?? null;
          const comparison = compareWithBase(value.valueType, value, baseValue, parsedText);
          const baseReview = baseValue?.reviews[0] ?? null;
          const carriesReview = comparison === 'unchanged' && baseReview !== null;
          const saved = await transaction.extractedValue.upsert({
            where: { versionId_fieldKey: { versionId: claim.versionId, fieldKey: value.fieldKey } },
            update: {},
            create: {
              versionId: claim.versionId,
              fieldKey: value.fieldKey,
              valueType: value.valueType,
              value: value.value,
              evidence: value.evidence,
              gapReason: value.gapReason,
              comparison,
              previousValueId: baseValue?.id ?? null,
              reviewState: carriesReview ? 'carried_over' : 'pending',
            },
            select: { id: true, _count: { select: { reviews: true } } },
          });
          if (carriesReview && baseReview && saved._count.reviews === 0) {
            await transaction.review.create({
              data: {
                valueId: saved.id,
                action: baseReview.action,
                correctedValue: baseReview.correctedValue,
                note: baseReview.note,
                carriedFromReviewId: baseReview.id,
              },
            });
          }
        }
        await transaction.extractionRun.update({
          where: { id: runId },
          data: {
            outcome: 'succeeded',
            finishedAt: new Date(),
            model: llm.model,
            prompt: llm.prompt,
            rawResponse: llm.rawResponse as Prisma.InputJsonValue,
            inputTokens: llm.usage.inputTokens,
            outputTokens: llm.usage.outputTokens,
            costUsd: llm.usage.costUsd,
          },
        });
        return 'committed';
      });
    } catch (err: any) {
      throw new Error(`commit failed for version ${input.claim.versionId}: ${err?.message}`);
    }
  }

  /** Records a failed attempt; transient errors go back to the queue with a backoff, others fail visibly. */
  async recordFailure(input: FailureInput): Promise<'failed' | 'requeued' | 'lost_claim'> {
    try {
      const { claim, runId, message, retryable } = input;
      const requeue = retryable && claim.attempt < RETRY.maxAttempts;
      return await this.prisma.$transaction(async (transaction) => {
        const updated = await transaction.documentVersion.updateMany({
          where: { id: claim.versionId, status: 'extracting', attempts: claim.attempt },
          data: requeue
            ? { status: 'queued', failureReason: message, leaseExpiresAt: leaseUntil(RETRY.baseBackoffMs * claim.attempt) }
            : { status: 'failed', failureReason: message, leaseExpiresAt: null },
        });
        await transaction.extractionRun.update({
          where: { id: runId },
          data: { outcome: updated.count === 1 ? 'failed' : 'discarded', finishedAt: new Date(), error: message },
        });
        if (updated.count === 0) return 'lost_claim';
        return requeue ? 'requeued' : 'failed';
      });
    } catch (err: any) {
      throw new Error(`recording failure failed for version ${input.claim.versionId}: ${err?.message}`);
    }
  }

  /** Versions Postgres says are unfinished and nobody currently holds a live lease on. */
  async findRecoverable(): Promise<string[]> {
    try {
      const now = new Date();
      const versions = await this.prisma.documentVersion.findMany({
        where: {
          OR: [
            { status: 'queued', OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lt: now } }] },
            { status: 'extracting', leaseExpiresAt: { lt: now } },
          ],
        },
        orderBy: { createdAt: 'asc' },
        take: RECONCILER.batchSize,
        select: { id: true },
      });
      return versions.map((version) => version.id);
    } catch (err: any) {
      throw new Error(`recoverable scan failed: ${err?.message}`);
    }
  }
}
