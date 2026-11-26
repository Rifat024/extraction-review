import { Inject, Injectable } from '@nestjs/common';
import { EXPECTED_FIELDS } from '@lomi/contracts';
import { CONFIG_ERRORS, ExtractionError, parsePdfText, validateExtraction, type Extractor } from '@lomi/extraction';
import type { WorkerConfig } from '../../commons/config';
import { logger } from '../../commons/logger';
import { EXTRACTOR, LEASE, WORKER_CONFIG } from './extraction.constants';
import { ExtractionRepository } from './extraction.repository';
import type { ClaimedVersion, RunResult } from './dto/extraction.interfaces';

@Injectable()
export class ExtractionService {
  constructor(
    private readonly repository: ExtractionRepository,
    @Inject(EXTRACTOR) private readonly extractor: Extractor,
    @Inject(WORKER_CONFIG) private readonly config: Pick<WorkerConfig, 'dailyExtractionLimit'>,
  ) {}

  /**
   * Caps model calls per UTC day so a public deployment cannot run up the API bill. The count
   * includes the run just started; concurrent workers can overshoot by at most their concurrency.
   */
  private async assertWithinDailyLimit(): Promise<void> {
    try {
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const runsToday = await this.repository.countRunsSince(startOfDay);
      if (runsToday > this.config.dailyExtractionLimit) {
        throw new ExtractionError('quota', CONFIG_ERRORS.dailyLimitReached);
      }
    } catch (err: any) {
      if (err instanceof ExtractionError) throw err;
      throw new Error(`daily limit check failed: ${err?.message}`);
    }
  }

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
      await this.assertWithinDailyLimit();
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
