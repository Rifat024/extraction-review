import { normalizeValue, type FieldDefinition } from '@lomi/contracts';
import { GAP_REASONS } from './extraction.constants';
import type { RawExtraction, ValidatedValue } from './extraction.interfaces';
import { valueSupportedByEvidence } from './evidence-support';
import { containsVerbatim } from './text';

function gap(definition: FieldDefinition, reason: string, evidence: string | null = null): ValidatedValue {
  try {
    return { fieldKey: definition.field, valueType: definition.type, value: null, evidence, gapReason: reason };
  } catch (err: any) {
    throw new Error(`gap construction failed: ${err?.message}`);
  }
}

/**
 * Turns the model's raw answer into values that are safe to show a reviewer. Anything that
 * cannot be traced to this version's text becomes a gap with a reason; nothing is guessed.
 */
export function validateExtraction(
  fields: FieldDefinition[],
  raw: RawExtraction,
  documentText: string,
): ValidatedValue[] {
  try {
    return fields.map((definition) => {
      const result = raw[definition.field];
      if (!result) return gap(definition, GAP_REASONS.notReturned);
      if (result.value === null || result.value.trim() === '') {
        return gap(definition, result.gap_reason?.trim() || GAP_REASONS.notFoundDefault);
      }
      if (!result.evidence?.trim()) return gap(definition, GAP_REASONS.missingEvidence);
      if (!containsVerbatim(documentText, result.evidence)) {
        return gap(definition, GAP_REASONS.evidenceNotInText);
      }
      const evidence = result.evidence.trim();
      const normalized = normalizeValue(definition.type, result.value);
      if (normalized === null) return gap(definition, GAP_REASONS.invalidFormat, evidence);
      if (!valueSupportedByEvidence(definition.type, normalized, evidence)) {
        return gap(definition, GAP_REASONS.valueNotInEvidence, evidence);
      }
      return { fieldKey: definition.field, valueType: definition.type, value: normalized, evidence, gapReason: null };
    });
  } catch (err: any) {
    throw new Error(`extraction validation failed: ${err?.message}`);
  }
}
