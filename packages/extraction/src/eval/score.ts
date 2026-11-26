import { normalizeValue } from '@lomi/contracts';
import type { ValidatedValue } from '../extraction.interfaces';
import type { FieldScore } from './eval.interfaces';

function sameAnswer(value: ValidatedValue, expected: string | null): boolean {
  try {
    if (expected === null) return value.value === null;
    if (value.value === null) return false;
    if (value.valueType === 'string') return value.value.toLowerCase() === expected.toLowerCase();
    return value.value === normalizeValue(value.valueType, expected);
  } catch (err: any) {
    throw new Error(`answer comparison failed: ${err?.message}`);
  }
}

/**
 * Scores validated values against ground truth. An expected null means the field is absent from
 * the document, so only a gap is correct; a guessed value there counts as a hallucination.
 */
export function scoreValues(values: ValidatedValue[], expected: Record<string, string | null>): FieldScore[] {
  try {
    return Object.entries(expected).map(([field, expectedValue]) => {
      const value = values.find((candidate) => candidate.fieldKey === field);
      const correct = value !== undefined && sameAnswer(value, expectedValue);
      const hallucinated = expectedValue === null && value?.value !== null && value !== undefined;
      return { field, expected: expectedValue, actual: value?.value ?? null, gapReason: value?.gapReason ?? null, correct, hallucinated };
    });
  } catch (err: any) {
    throw new Error(`scoring failed: ${err?.message}`);
  }
}
