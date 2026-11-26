import type { Comparison, FieldValueType } from '@lomi/contracts';
import type { ComparableValue } from './extraction.interfaces';
import { containsVerbatim } from './text';

/**
 * A value is unchanged when it extracts to the same normalized value and the passage that
 * supported it in the base version still appears, verbatim, somewhere in the new text.
 * Position is ignored, so unrelated edits that shift the document around do not matter,
 * and the check does not depend on the model quoting or capitalizing identically on both runs.
 */
export function compareWithBase(
  valueType: FieldValueType,
  current: ComparableValue,
  base: ComparableValue | null,
  currentText: string,
): Comparison {
  try {
    if (!base) return 'first_version';
    if (!sameValue(valueType, current.value, base.value)) return 'changed';
    if (current.value === null) return 'unchanged';
    if (!base.evidence) return 'changed';
    return containsVerbatim(currentText, base.evidence) ? 'unchanged' : 'changed';
  } catch (err: any) {
    throw new Error(`carry-over comparison failed: ${err?.message}`);
  }
}

function sameValue(valueType: FieldValueType, left: string | null, right: string | null): boolean {
  try {
    if (left === null || right === null) return left === right;
    return valueType === 'string' ? left.toLowerCase() === right.toLowerCase() : left === right;
  } catch (err: any) {
    throw new Error(`value comparison failed: ${err?.message}`);
  }
}
