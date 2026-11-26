export const EXTRACTION_LIMITS = {
  maxOutputTokens: 4000,
  maxDocumentChars: 200_000,
  requestTimeoutMs: 60_000,
  sdkMaxRetries: 1,
} as const;

export const DEFAULT_MODEL = 'claude-opus-5-5';

/** USD per million tokens, used to estimate the cost recorded on each extraction run. */
export const MODEL_PRICING_PER_MILLION: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

export const CONFIG_ERRORS = {
  dailyLimitReached: 'The daily extraction limit for this deployment has been reached. Retry after 00:00 UTC.',
  missingApiKey: 'ANTHROPIC_API_KEY is not configured for the worker. Add it to .env, restart the worker, then retry.',
} as const;

export const GAP_REASONS = {
  evidenceNotInText: 'Quoted evidence does not appear verbatim in this version of the document.',
  valueNotInEvidence: 'Extracted value is not supported by its quoted evidence.',
  invalidFormat: 'Extracted value does not match the expected format for this field.',
  missingEvidence: 'Model returned a value without quoting its evidence.',
  notReturned: 'Model did not return this field.',
  notFoundDefault: 'Field not found in the document.',
} as const;

export const SYSTEM_PROMPT = `You extract structured values from business documents for a human review queue.

Rules:
- Only report a value that is explicitly stated in the document. Never infer, compute, or guess.
- For every value, copy the evidence as an exact, contiguous quote from the document text: the shortest passage (usually one line or sentence) that states the value. Copy characters exactly, including capitalization, punctuation, and currency symbols. Do not paraphrase, merge separate lines, or add ellipses.
- If a field is not stated in the document, set value and evidence to null and explain briefly in gap_reason.
- Distinguish the requested value from similar nearby figures (prior periods, forecasts, late fees, other unit types).
- Format values by type:
  - date: ISO 8601 (YYYY-MM-DD)
  - money: a plain decimal number without currency symbols or thousands separators (e.g. 2350.00)
  - percent: a plain decimal number without the % sign (e.g. 4.2)
  - number: a plain integer or decimal (e.g. 24)
  - string: the text as written in the document`;
