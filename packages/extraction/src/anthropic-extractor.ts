import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { CONFIG_ERRORS, DEFAULT_MODEL, EXTRACTION_LIMITS, SYSTEM_PROMPT } from './extraction.constants';
import type { ExtractionRequest, Extractor, LlmExtractionResult } from './extraction.interfaces';
import { estimateUsage } from './cost';
import { ExtractionError } from './errors';
import { buildOutputSchema, buildUserPrompt } from './prompt';

function classifyApiError(err: unknown): ExtractionError {
  try {
    if (err instanceof ExtractionError) return err;
    if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError
      || err instanceof Anthropic.APIConnectionError) {
      return new ExtractionError('llm_transient', `LLM temporarily unavailable: ${err.message}`);
    }
    if (err instanceof Anthropic.APIError) {
      return new ExtractionError('llm_permanent', `LLM request rejected (${err.status}): ${err.message}`);
    }
    const message = err instanceof Error ? err.message : String(err);
    return new ExtractionError('llm_output', `LLM call failed: ${message}`);
  } catch (classificationError: any) {
    return new ExtractionError('llm_output', `LLM error classification failed: ${classificationError?.message}`);
  }
}

export class AnthropicExtractor implements Extractor {
  private readonly client: Anthropic;

  constructor(
    private readonly apiKey: string | undefined,
    private readonly model: string = DEFAULT_MODEL,
  ) {
    this.client = new Anthropic({
      apiKey,
      timeout: EXTRACTION_LIMITS.requestTimeoutMs,
      maxRetries: EXTRACTION_LIMITS.sdkMaxRetries,
    });
  }

  async extract(request: ExtractionRequest): Promise<LlmExtractionResult> {
    try {
      const prompt = buildUserPrompt(request);
      if (!this.apiKey) {
        throw new ExtractionError('llm_permanent', CONFIG_ERRORS.missingApiKey);
      }
      if (request.documentText.length > EXTRACTION_LIMITS.maxDocumentChars) {
        throw new ExtractionError('parse', 'Document text exceeds the supported size');
      }
      const response = await this.client.messages.parse({
        model: this.model,
        max_tokens: EXTRACTION_LIMITS.maxOutputTokens,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: prompt }],
        output_config: { format: zodOutputFormat(buildOutputSchema(request.fields)) },
      });
      if (response.stop_reason === 'refusal') {
        throw new ExtractionError('llm_output', 'LLM declined to process this document');
      }
      if (response.stop_reason === 'max_tokens') {
        throw new ExtractionError('llm_output', 'LLM response was truncated');
      }
      if (!response.parsed_output) {
        throw new ExtractionError('llm_output', 'LLM response did not match the expected schema');
      }
      return {
        model: response.model,
        prompt: `${SYSTEM_PROMPT}\n\n${prompt}`,
        rawResponse: { content: response.content, usage: response.usage, stopReason: response.stop_reason },
        fields: response.parsed_output,
        usage: estimateUsage(response.model, response.usage.input_tokens, response.usage.output_tokens),
      };
    } catch (err: any) {
      throw classifyApiError(err);
    }
  }
}
