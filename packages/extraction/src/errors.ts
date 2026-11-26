import type { ExtractionErrorKind } from './extraction.interfaces';

export class ExtractionError extends Error {
  constructor(
    readonly kind: ExtractionErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'ExtractionError';
  }

  get retryable(): boolean {
    try {
      return this.kind === 'llm_transient';
    } catch {
      return false;
    }
  }
}
