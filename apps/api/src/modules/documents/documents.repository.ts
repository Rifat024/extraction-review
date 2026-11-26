import { Injectable } from '@nestjs/common';
import { Prisma } from '@lomi/db';
import { EXPECTED_FIELDS, type DocumentDetail, type DocumentSummary, type ProgressCounts, type VersionText } from '@lomi/contracts';
import { PrismaService } from '../../commons/prisma.service';
import type { CreatedVersion, NewDocumentInput, RetryOutcome } from './dto/documents.interfaces';
import {
  addToProgress,
  asDocumentType,
  emptyProgress,
  toValueView,
  toVersionSummary,
  VALUE_INCLUDE,
  VERSION_SUMMARY_SELECT,
} from './documents.views';

const UNFINISHED_STATUSES = ['queued', 'extracting'] as const;

@Injectable()
export class DocumentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async documentExists(id: string): Promise<boolean> {
    try {
      return (await this.prisma.document.count({ where: { id } })) > 0;
    } catch (err: any) {
      throw new Error(`document lookup failed: ${err?.message}`);
    }
  }

  async createDocument(input: NewDocumentInput): Promise<CreatedVersion> {
    try {
      const document = await this.prisma.document.create({
        data: {
          id: input.id,
          type: input.type,
          title: input.title,
          versions: { create: { versionNumber: 1, fileName: input.fileName, fileData: input.fileData } },
        },
        select: { id: true, versions: { select: { id: true } } },
      });
      const firstVersion = document.versions[0];
      if (!firstVersion) throw new Error('first version was not created');
      return { documentId: document.id, versionId: firstVersion.id, versionNumber: 1 };
    } catch (err: any) {
      throw new Error(`document creation failed: ${err?.message}`);
    }
  }

  /**
   * Adds the next version and supersedes any version still waiting on extraction: a newer
   * revision makes that work moot, and its result would never become current anyway.
   * Returns null when two uploads raced for the same version number.
   */
  async createNextVersion(documentId: string, fileName: string, fileData: Uint8Array<ArrayBuffer>): Promise<CreatedVersion | null> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const latest = await transaction.documentVersion.findFirst({
          where: { documentId },
          orderBy: { versionNumber: 'desc' },
          select: { versionNumber: true },
        });
        const versionNumber = (latest?.versionNumber ?? 0) + 1;
        await transaction.documentVersion.updateMany({
          where: { documentId, status: { in: [...UNFINISHED_STATUSES] } },
          data: { status: 'superseded', leaseExpiresAt: null },
        });
        const version = await transaction.documentVersion.create({
          data: { documentId, versionNumber, fileName, fileData },
          select: { id: true },
        });
        return { documentId, versionId: version.id, versionNumber };
      });
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return null;
      throw new Error(`version creation failed: ${err?.message}`);
    }
  }

  async markCurrentForRetry(documentId: string): Promise<RetryOutcome> {
    try {
      const current = await this.prisma.documentVersion.findFirst({
        where: { documentId },
        orderBy: { versionNumber: 'desc' },
        select: { id: true, status: true },
      });
      if (!current) return 'DOCUMENT_NOT_FOUND';
      const reset = await this.prisma.documentVersion.updateMany({
        where: { id: current.id, status: 'failed' },
        data: { status: 'queued', attempts: 0, failureReason: null, leaseExpiresAt: null },
      });
      return reset.count === 1 ? { versionId: current.id } : 'NOT_RETRYABLE';
    } catch (err: any) {
      throw new Error(`retry reset failed: ${err?.message}`);
    }
  }

  private async progressByVersion(versionIds: string[]): Promise<Map<string, ProgressCounts>> {
    try {
      const groups = await this.prisma.extractedValue.groupBy({
        by: ['versionId', 'reviewState'],
        where: { versionId: { in: versionIds } },
        _count: { _all: true },
      });
      const progress = new Map(versionIds.map((versionId) => [versionId, emptyProgress()]));
      for (const group of groups) {
        addToProgress(progress.get(group.versionId) ?? emptyProgress(), group.reviewState, group._count._all);
      }
      return progress;
    } catch (err: any) {
      throw new Error(`progress query failed: ${err?.message}`);
    }
  }

  async listSummaries(documentId?: string): Promise<DocumentSummary[]> {
    try {
      const documents = await this.prisma.document.findMany({
        where: documentId ? { id: documentId } : undefined,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          type: true,
          title: true,
          versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: VERSION_SUMMARY_SELECT },
        },
      });
      const withVersion = documents.flatMap((document) => {
        const current = document.versions[0];
        return current ? [{ ...document, current }] : [];
      });
      const progress = await this.progressByVersion(withVersion.map((document) => document.current.id));
      return withVersion.map(({ current, ...document }) => {
        return {
          id: document.id,
          type: asDocumentType(document.type),
          title: document.title,
          status: current.status,
          currentVersion: toVersionSummary(current),
          progress: progress.get(current.id) ?? emptyProgress(),
          updatedAt: current.updatedAt.toISOString(),
        };
      });
    } catch (err: any) {
      throw new Error(`document list failed: ${err?.message}`);
    }
  }

  async getDetail(documentId: string, versionNumber?: number): Promise<DocumentDetail | 'DOCUMENT_NOT_FOUND' | 'VERSION_NOT_FOUND'> {
    try {
      const [summary] = await this.listSummaries(documentId);
      if (!summary) return 'DOCUMENT_NOT_FOUND';
      const versions = await this.prisma.documentVersion.findMany({
        where: { documentId },
        orderBy: { versionNumber: 'desc' },
        select: VERSION_SUMMARY_SELECT,
      });
      const viewed = versionNumber === undefined
        ? versions[0]
        : versions.find((version) => version.versionNumber === versionNumber);
      if (!viewed) return 'VERSION_NOT_FOUND';
      const values = await this.prisma.extractedValue.findMany({
        where: { versionId: viewed.id },
        orderBy: { createdAt: 'asc' },
        include: VALUE_INCLUDE,
      });
      const fieldOrder = EXPECTED_FIELDS[summary.type].map((definition) => definition.field);
      const ordered = [...values].sort((left, right) => fieldOrder.indexOf(left.fieldKey) - fieldOrder.indexOf(right.fieldKey));
      return {
        ...summary,
        viewedVersion: toVersionSummary(viewed),
        versions: versions.map(toVersionSummary),
        values: ordered.map(toValueView),
      };
    } catch (err: any) {
      throw new Error(`document detail failed: ${err?.message}`);
    }
  }

  async getVersionText(documentId: string, versionNumber: number): Promise<VersionText | null> {
    try {
      const version = await this.prisma.documentVersion.findUnique({
        where: { documentId_versionNumber: { documentId, versionNumber } },
        select: { versionNumber: true, parsedText: true },
      });
      return version ? { versionNumber: version.versionNumber, text: version.parsedText } : null;
    } catch (err: any) {
      throw new Error(`version text lookup failed: ${err?.message}`);
    }
  }
}
