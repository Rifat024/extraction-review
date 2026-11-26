import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DOCUMENT_TYPES, type DocumentType } from '@lomi/contracts';
import { AppModule } from './app.module';
import { API_CONFIG } from './commons/commons.constants';
import type { ApiConfig } from './commons/config';
import { logger } from './commons/logger';
import { installProcessHandlers } from './commons/process-handlers';
import { DocumentsService } from './modules/documents/documents.service';

interface ManifestDocument {
  id: string;
  type: string;
  title: string;
  versions: { version: number; file: string }[];
}

/** Seeds version 1 of every fixture document. Idempotent: existing documents are skipped. */
async function seed(): Promise<void> {
  let app: INestApplicationContext | null = null;
  try {
    installProcessHandlers(logger);
    app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
    const config = app.get<ApiConfig>(API_CONFIG);
    const documentsService = app.get(DocumentsService);
    const manifest: ManifestDocument[] = JSON.parse(await readFile(join(config.fixturesDir, 'documents.json'), 'utf8'));
    for (const entry of manifest) {
      const firstVersion = entry.versions.find((version) => version.version === 1);
      if (!firstVersion || !DOCUMENT_TYPES.includes(entry.type as DocumentType)) {
        throw new Error(`fixture ${entry.id} has no version 1 or an unknown type`);
      }
      const fileData = new Uint8Array(await readFile(join(config.fixturesDir, firstVersion.file)));
      const result = await documentsService.seedDocument({
        id: entry.id,
        type: entry.type as DocumentType,
        title: entry.title,
        fileName: firstVersion.file.split('/').pop() ?? firstVersion.file,
        fileData,
      });
      if (!result.ok) throw new Error(`seeding ${entry.id} failed with ${result.code}`);
      logger.info({ documentId: entry.id, result: result.data }, 'seeded fixture');
    }
  } catch (err: any) {
    logger.error({ err: err?.message }, 'seed failed');
    process.exitCode = 1;
  } finally {
    await app?.close();
  }
}

void seed();
