import { MODEL_PRICING_PER_MILLION } from './extraction.constants';
import type { TokenUsage } from './extraction.interfaces';

/** Null when the model has no known price, so an unknown cost is never reported as zero. */
export function estimateUsage(model: string, inputTokens: number, outputTokens: number): TokenUsage {
  try {
    const pricing = MODEL_PRICING_PER_MILLION[model] ?? Object.entries(MODEL_PRICING_PER_MILLION)
      .find(([known]) => model.startsWith(known))?.[1];
    const costUsd = pricing
      ? Number(((inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000).toFixed(6))
      : null;
    return { inputTokens, outputTokens, costUsd };
  } catch (err: any) {
    throw new Error(`usage estimate failed: ${err?.message}`);
  }
}
