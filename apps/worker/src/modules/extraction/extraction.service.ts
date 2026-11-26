import { Inject, Injectable } from '@nestjs/common';
import { EXPECTED_FIELDS } from '@lomi/contracts';
import { ExtractionError, parsePdfText, validateExtraction, type Extractor } from '@lomi/extraction';
import { logger } from '../../commons/logger';
import { EXTRACTOR, LEASE } from './extraction.constants';
import { ExtractionRepository } from './extraction.repository';
import type { ClaimedVersion, RunResult } from './dto/extraction.interfaces';

@Injectable()
export class ExtractionService {
  constructor(
    private readonly repository: ExtractionRepository,
    @Inject(EXTRACTOR) private readonly extractor: Extractor,
  ) {}

  /**
   * Runs one extraction attempt for a version. Safe to call any number of times for the same
   * version: only the caller that wins the claim does work, and only a run that still holds
   * the claim at commit time writes anything.
   */
  async runExtraction(versionId: string): Promise<RunResult> {
    try {
      const claim = await this.repository.claim(versionId);
      if (!claim) {
        logger.debug({ versionId }, 'extraction_claim_skipped');
        return 'skipped';
      }
      return await this.runClaimed(claim);
    } catch (err: any) {
      logger.error({ err: err?.message, versionId }, 'extraction run failed');
      throw err;
    }
  }

  private renewLease(claim: ClaimedVersion): void {
    try {
      this.repository.renewLease(claim).catch((err: unknown) => {
        logger.error({ err: err instanceof Error ? err.message : String(err), versionId: claim.versionId }, 'lease heartbeat failed');
      });
    } catch (err: any) {
      logger.error({ err: err?.message, versionId: claim.versionId }, 'lease heartbeat scheduling failed');
    }
  }

  private async runClaimed(claim: ClaimedVersion): Promise<RunResult> {
    let heartbeat: NodeJS.Timeout | undefined;
    let runId: string | null = null;
    try {
      runId = await this.repository.startRun(claim);
      heartbeat = setInterval(() => this.renewLease(claim), LEASE.heartbeatMs);
      const parsedText = claim.parsedText ?? await parsePdfText(claim.fileData);
      if (claim.parsedText === null) await this.repository.saveParsedText(claim, parsedText);
      const fields = EXPECTED_FIELDS[claim.documentType];
      const llm = await this.extractor.extract({ documentType: claim.documentType, fields, documentText: parsedText });
      const values = validateExtraction(fields, llm.fields, parsedText);
      const outcome = await this.repository.commitExtraction({ claim, runId, parsedText, values, llm });
      logger.info({ versionId: claim.versionId, attempt: claim.attempt, outcome }, 'extraction finished');
      return outcome;
    } catch (err: any) {
      if (!runId) throw err;
      const extractionError = err instanceof ExtractionError ? err : null;
      const message = extractionError?.message ?? `Unexpected extraction error: ${err?.message}`;
      const result = await this.repository.recordFailure({
        claim,
        runId,
        message,
        retryable: extractionError ? extractionError.retryable : true,
      });
      logger.error({ versionId: claim.versionId, attempt: claim.attempt, result, err: message }, 'extraction attempt failed');
      return result;
    } finally {
      if (heartbeat) clearInterval(heartbeat);
    }
  }
}
