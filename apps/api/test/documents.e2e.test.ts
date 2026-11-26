import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import type Redis from 'ioredis';
import type { ExtractionQueue } from '@lomi/queue';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { API_CONFIG, EXTRACTION_QUEUE } from '../src/commons/commons.constants';
import { configureHttp } from '../src/commons/security/http-hardening';
import { REDIS_CLIENT } from '../src/commons/security/security.constants';
import { PrismaService } from '../src/commons/prisma.service';

const fixture = (fileName: string) => readFileSync(join(__dirname, '../../../fixtures/documents', fileName));

describe('documents API', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let queue: ExtractionQueue;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false, bodyParser: false });
    configureHttp(app, app.get(API_CONFIG), helmet);
    await app.init();
    prisma = app.get(PrismaService);
    queue = app.get(EXTRACTION_QUEUE);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE "Review", "ExtractedValue", "ExtractionRun", "DocumentVersion", "Document" CASCADE');
    await app.get<Redis>(REDIS_CLIENT).flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  const upload = (type = 'invoice', fileName = 'invoice-001.pdf') =>
    request(app.getHttpServer()).post('/documents').field('type', type).attach('file', fixture(fileName), fileName);

  /** Stands in for the worker: marks the current version extracted with one value per field. */
  async function markExtracted(documentId: string, versionNumber = 1): Promise<string[]> {
    const version = await prisma.documentVersion.update({
      where: { documentId_versionNumber: { documentId, versionNumber } },
      data: { status: 'extracted', parsedText: 'Total Due: $5,230.29' },
    });
    const total = await prisma.extractedValue.create({
      data: { versionId: version.id, fieldKey: 'total_amount', valueType: 'money', value: '5230.29', evidence: 'Total Due: $5,230.29' },
    });
    const gap = await prisma.extractedValue.create({
      data: { versionId: version.id, fieldKey: 'due_date', valueType: 'date', value: null, gapReason: 'Not stated.' },
    });
    return [total.id, gap.id];
  }

  it('accepts an upload immediately as queued and enqueues exactly one job', async () => {
    const started = Date.now();
    const response = await upload().expect(202);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(response.body).toMatchObject({ type: 'invoice', status: 'queued', currentVersion: { versionNumber: 1 } });
    const version = await prisma.documentVersion.findFirstOrThrow({ where: { documentId: response.body.id } });
    expect(await queue.getJob(version.id)).toBeDefined();
  });

  it('rejects files that are not PDFs and unknown document types', async () => {
    const notPdf = await request(app.getHttpServer()).post('/documents').field('type', 'invoice')
      .attach('file', Buffer.from('hello'), 'notes.txt').expect(400);
    expect(notPdf.body.code).toBe('FILE_NOT_PDF');
    const badType = await upload('receipt').expect(400);
    expect(badType.body.code).toBe('DOCUMENT_TYPE_INVALID');
    const missingFile = await request(app.getHttpServer()).post('/documents').field('type', 'invoice').expect(400);
    expect(missingFile.body.code).toBe('FILE_REQUIRED');
  });

  it('returns coded errors for unknown routes and oversized uploads', async () => {
    expect((await request(app.getHttpServer()).get('/nope').expect(404)).body.code).toBe('NOT_FOUND');
    const oversized = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(11 * 1024 * 1024)]);
    const tooLarge = await request(app.getHttpServer()).post('/documents').field('type', 'invoice')
      .attach('file', oversized, 'big.pdf').expect(413);
    expect(tooLarge.body.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns coded 404s', async () => {
    expect((await request(app.getHttpServer()).get('/documents/missing').expect(404)).body.code).toBe('DOCUMENT_NOT_FOUND');
    expect((await request(app.getHttpServer()).post('/values/missing/review').send({ action: 'approve' }).expect(404)).body.code).toBe('VALUE_NOT_FOUND');
  });

  it('approves and corrects values as annotations and reports progress', async () => {
    const { body: document } = await upload().expect(202);
    const [totalId, gapId] = await markExtracted(document.id);

    const invalid = await request(app.getHttpServer()).post(`/values/${totalId}/review`).send({ action: 'correct', value: 'about five grand' }).expect(400);
    expect(invalid.body.code).toBe('CORRECTION_VALUE_INVALID');
    const empty = await request(app.getHttpServer()).post(`/values/${totalId}/review`).send({ action: 'correct' }).expect(400);
    expect(empty.body.code).toBe('CORRECTION_VALUE_REQUIRED');

    const corrected = await request(app.getHttpServer()).post(`/values/${totalId}/review`)
      .send({ action: 'correct', value: '$5,320.29', note: 'Typo in the PDF' }).expect(200);
    expect(corrected.body).toMatchObject({ value: '5230.29', effectiveValue: '5320.29', reviewState: 'corrected', latestReview: { note: 'Typo in the PDF' } });

    const confirmedGap = await request(app.getHttpServer()).post(`/values/${gapId}/review`).send({ action: 'approve' }).expect(200);
    expect(confirmedGap.body).toMatchObject({ isGap: true, reviewState: 'approved' });

    const progress = await request(app.getHttpServer()).get(`/documents/${document.id}/progress`).expect(200);
    expect(progress.body).toEqual({ pending: 0, approved: 1, corrected: 1, carriedOver: 0, total: 2 });
  });

  it('supersedes an unfinished version, keeps history, and only reviews the current version', async () => {
    const { body: document } = await upload().expect(202);
    const [totalId] = await markExtracted(document.id);

    const second = await request(app.getHttpServer()).post(`/documents/${document.id}/versions`)
      .attach('file', fixture('invoice-001.v2.pdf'), 'invoice-001.v2.pdf').expect(202);
    expect(second.body).toMatchObject({ status: 'queued', currentVersion: { versionNumber: 2 } });

    const third = await request(app.getHttpServer()).post(`/documents/${document.id}/versions`)
      .attach('file', fixture('invoice-001.v2.pdf'), 'invoice-001.v2.pdf').expect(202);
    expect(third.body.currentVersion.versionNumber).toBe(3);

    const detail = await request(app.getHttpServer()).get(`/documents/${document.id}`).expect(200);
    expect(detail.body.versions.map((version: { status: string }) => version.status)).toEqual(['queued', 'superseded', 'extracted']);

    const oldVersion = await request(app.getHttpServer()).get(`/documents/${document.id}?version=1`).expect(200);
    expect(oldVersion.body.values).toHaveLength(2);

    const stale = await request(app.getHttpServer()).post(`/values/${totalId}/review`).send({ action: 'approve' }).expect(409);
    expect(stale.body.code).toBe('VALUE_NOT_CURRENT');
  });

  it('retries only a failed current version', async () => {
    const { body: document } = await upload().expect(202);
    expect((await request(app.getHttpServer()).post(`/documents/${document.id}/retry`).expect(409)).body.code).toBe('NOT_RETRYABLE');
    await prisma.documentVersion.updateMany({ where: { documentId: document.id }, data: { status: 'failed', failureReason: 'LLM down', attempts: 3 } });
    await queue.obliterate({ force: true });
    const retried = await request(app.getHttpServer()).post(`/documents/${document.id}/retry`).expect(202);
    expect(retried.body).toMatchObject({ status: 'queued', currentVersion: { attempts: 0, failureReason: null } });
    expect(await queue.getJob(retried.body.currentVersion.id)).toBeDefined();
  });
});
