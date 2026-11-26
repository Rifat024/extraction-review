import type { FieldValueType } from '@lomi/contracts';

function numbersIn(text: string): number[] {
  try {
    const matches = text.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(\.\d+)?/g) ?? [];
    return matches.map((match) => Number(match));
  } catch (err: any) {
    throw new Error(`number scan failed: ${err?.message}`);
  }
}

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/**
 * A cheap grounding check that the normalized value is actually stated by its evidence,
 * so a verbatim quote cannot be paired with an unrelated value.
 */
export function valueSupportedByEvidence(valueType: FieldValueType, value: string, evidence: string): boolean {
  try {
    switch (valueType) {
      case 'money':
      case 'percent':
      case 'number':
        return numbersIn(evidence).some((candidate) => Math.abs(candidate - Number(value)) < 1e-9);
      case 'string':
        return evidence.replace(/\s+/g, ' ').toLowerCase().includes(value.toLowerCase());
      case 'date': {
        const [year, month, day] = value.split('-');
        const lowered = evidence.toLowerCase();
        if (evidence.includes(value)) return true;
        const evidenceNumbers = numbersIn(evidence);
        const hasYear = evidenceNumbers.includes(Number(year));
        const hasDay = evidenceNumbers.includes(Number(day));
        const monthName = MONTH_NAMES[Number(month) - 1]?.slice(0, 3);
        const hasMonth = (monthName !== undefined && lowered.includes(monthName))
          || evidenceNumbers.includes(Number(month));
        return hasYear && hasMonth && hasDay;
      }
    }
  } catch (err: any) {
    throw new Error(`evidence support check failed: ${err?.message}`);
  }
}
