import { ExtractionError } from '@lomi/extraction';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addVersion, createHarness, createInvoice, resetDatabase, type Harness } from './helpers';

describe('extraction coordination', () => {
  let harness: Harness;

  beforeAll(() => { harness = createHarness(); });
  beforeEach(async () => { await resetDatabase(harness); harness.extractor.failure = null; harness.extractor.delayMs = 0; harness.extractor.calls = 0; harness.limits.dailyExtractionLimit = 1000; });
  afterAll(async () => { await harness.queue.close(); await harness.prisma.$disconnect(); });

  const valuesOf = (versionId: string) =>
    harness.prisma.extractedValue.findMany({ where: { versionId }, include: { reviews: true } });

  it('extracts once; running the same version again does nothing', async () => {
    const { versionId } = await createInvoice(harness);
    expect(await harness.service.runExtraction(versionId)).toBe('committed');
    expect(await harness.service.runExtraction(versionId)).toBe('skipped');
    expect(await valuesOf(versionId)).toHaveLength(5);
    const version = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(version).toMatchObject({ status: 'extracted', attempts: 1 });
    expect(version.parsedText).toContain('Invoice Number: INV-2025-0847');
  });

  it('records token usage and cost on the successful run', async () => {
    const { versionId } = await createInvoice(harness);
    await harness.service.runExtraction(versionId);
    const run = await harness.prisma.extractionRun.findFirstOrThrow({ where: { versionId } });
    expect(run).toMatchObject({ outcome: 'succeeded', inputTokens: 900, outputTokens: 300 });
    expect(Number(run.costUsd)).toBeCloseTo(0.0096);
  });

  it('stops calling the model once the daily limit is reached and fails visibly', async () => {
    harness.limits.dailyExtractionLimit = 1;
    const first = await createInvoice(harness);
    const second = await createInvoice(harness);
    expect(await harness.service.runExtraction(first.versionId)).toBe('committed');
    expect(await harness.service.runExtraction(second.versionId)).toBe('failed');
    expect(harness.extractor.calls).toBe(1);
    const blocked = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: second.versionId } });
    expect(blocked.status).toBe('failed');
    expect(blocked.failureReason).toMatch(/daily extraction limit/i);
  });

  it('lets only one of two concurrent runs do the work', async () => {
    const { versionId } = await createInvoice(harness);
    harness.extractor.delayMs = 200;
    const results = await Promise.all([harness.service.runExtraction(versionId), harness.service.runExtraction(versionId)]);
    expect(results.sort()).toEqual(['committed', 'skipped']);
    expect(harness.extractor.calls).toBe(1);
    expect(await valuesOf(versionId)).toHaveLength(5);
  });

  it('reclaims a version whose worker died, and the dead run can no longer commit', async () => {
    const { versionId } = await createInvoice(harness);
    const staleClaim = await harness.repository.claim(versionId);
    expect(staleClaim?.attempt).toBe(1);
    await harness.prisma.documentVersion.update({ where: { id: versionId }, data: { leaseExpiresAt: new Date(Date.now() - 1000) } });

    expect(await harness.service.runExtraction(versionId)).toBe('committed');

    const staleRunId = await harness.repository.startRun(staleClaim!);
    const outcome = await harness.repository.commitExtraction({
      claim: staleClaim!,
      runId: staleRunId,
      parsedText: 'stale',
      values: [],
      llm: { model: 'fake', prompt: 'p', rawResponse: {}, fields: {}, usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 } },
    });
    expect(outcome).toBe('lost_claim');
    expect(await valuesOf(versionId)).toHaveLength(5);
    const staleRun = await harness.prisma.extractionRun.findUniqueOrThrow({ where: { id: staleRunId } });
    expect(staleRun.outcome).toBe('discarded');
  });

  it('records a permanent LLM error as a visible, retryable failure', async () => {
    const { versionId } = await createInvoice(harness);
    harness.extractor.failure = new ExtractionError('llm_permanent', 'LLM request rejected (401): invalid x-api-key');
    expect(await harness.service.runExtraction(versionId)).toBe('failed');
    const version = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId }, include: { runs: true } });
    expect(version).toMatchObject({ status: 'failed', failureReason: 'LLM request rejected (401): invalid x-api-key', leaseExpiresAt: null });
    expect(version.runs.map((run) => run.outcome)).toEqual(['failed']);
    expect(await valuesOf(versionId)).toHaveLength(0);
  });

  it('puts a transient error back in the queue with a backoff, then fails after the last attempt', async () => {
    const { versionId } = await createInvoice(harness);
    harness.extractor.failure = new ExtractionError('llm_transient', 'LLM temporarily unavailable: overloaded');
    expect(await harness.service.runExtraction(versionId)).toBe('requeued');
    const queued = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(queued.status).toBe('queued');
    expect(queued.leaseExpiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(await harness.service.runExtraction(versionId)).toBe('skipped');

    for (let attempt = 2; attempt <= 3; attempt += 1) {
      await harness.prisma.documentVersion.update({ where: { id: versionId }, data: { leaseExpiresAt: new Date(Date.now() - 1) } });
      await harness.service.runExtraction(versionId);
    }
    const failed = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(failed).toMatchObject({ status: 'failed', attempts: 3 });
  });

  it('marks an unreadable PDF as failed instead of throwing', async () => {
    const { versionId } = await createInvoice(harness);
    await harness.prisma.documentVersion.update({ where: { id: versionId }, data: { fileData: new Uint8Array(Buffer.from('%PDF-1.4 broken')) } });
    expect(await harness.service.runExtraction(versionId)).toBe('failed');
    const version = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(version.status).toBe('failed');
    expect(version.failureReason).toMatch(/PDF/);
  });

  it('re-enqueues unfinished work from Postgres after Redis loses every job', async () => {
    const queued = await createInvoice(harness);
    const stuck = await createInvoice(harness);
    const done = await createInvoice(harness);
    await harness.prisma.documentVersion.update({ where: { id: stuck.versionId }, data: { status: 'extracting', attempts: 1, leaseExpiresAt: new Date(Date.now() - 1000) } });
    await harness.service.runExtraction(done.versionId);
    await harness.queue.obliterate({ force: true });

    expect(await harness.reconciler.reconcile()).toBe(2);
    const jobIds = (await harness.queue.getJobs(['waiting'])).map((job) => job.id).sort();
    expect(jobIds).toEqual([queued.versionId, stuck.versionId].sort());

    expect(await harness.reconciler.reconcile()).toBe(2);
    expect(await harness.queue.getJobCounts('waiting')).toMatchObject({ waiting: 2 });

    expect(await harness.service.runExtraction(stuck.versionId)).toBe('committed');
  });

  it('carries reviews over for unchanged evidence and re-opens the two changed fields', async () => {
    const { documentId, versionId } = await createInvoice(harness);
    await harness.service.runExtraction(versionId);
    for (const value of await valuesOf(versionId)) {
      const corrected = value.fieldKey === 'vendor_name';
      await harness.prisma.review.create({
        data: { valueId: value.id, action: corrected ? 'correct' : 'approve', correctedValue: corrected ? 'Meridian Office Supplies LLC' : null, note: corrected ? 'Use registered name' : null },
      });
      await harness.prisma.extractedValue.update({ where: { id: value.id }, data: { reviewState: corrected ? 'corrected' : 'approved' } });
    }

    const versionTwoId = await addVersion(harness, documentId, 'invoice-001.v2.pdf');
    expect(await harness.service.runExtraction(versionTwoId)).toBe('committed');

    const values = Object.fromEntries((await valuesOf(versionTwoId)).map((value) => [value.fieldKey, value]));
    expect(values.due_date).toMatchObject({ reviewState: 'pending', comparison: 'changed', value: '2025-11-13' });
    expect(values.total_amount).toMatchObject({ reviewState: 'pending', comparison: 'changed', value: '6126.45' });
    expect(values.due_date?.previousValueId).not.toBeNull();
    for (const field of ['invoice_number', 'issue_date', 'vendor_name']) {
      expect(values[field]).toMatchObject({ reviewState: 'carried_over', comparison: 'unchanged' });
      expect(values[field]?.reviews).toHaveLength(1);
    }
    expect(values.vendor_name?.reviews[0]).toMatchObject({ action: 'correct', correctedValue: 'Meridian Office Supplies LLC' });

    const versionTwo = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionTwoId } });
    expect(versionTwo.baseVersionId).toBe(versionId);
    expect(await valuesOf(versionId)).toHaveLength(5);
  });

  it('discards the result of a version superseded while it was extracting', async () => {
    const { documentId, versionId } = await createInvoice(harness);
    harness.extractor.delayMs = 300;
    const inFlight = harness.service.runExtraction(versionId);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const versionTwoId = await addVersion(harness, documentId, 'invoice-001.v2.pdf');

    expect(await inFlight).toBe('lost_claim');
    const versionOne = await harness.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId }, include: { runs: true } });
    expect(versionOne.status).toBe('superseded');
    expect(versionOne.runs[0]?.outcome).toBe('discarded');
    expect(await valuesOf(versionId)).toHaveLength(0);

    harness.extractor.delayMs = 0;
    expect(await harness.service.runExtraction(versionTwoId)).toBe('committed');
    const values = await valuesOf(versionTwoId);
    expect(values.every((value) => value.comparison === 'first_version' && value.reviewState === 'pending')).toBe(true);
  });
});
