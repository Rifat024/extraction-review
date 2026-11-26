import type { FieldValueType } from './index';

const NUMERIC_PATTERN = /^-?\d+(\.\d+)?$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function canonicalNumber(raw: string, fractionDigits?: number): string | null {
  try {
    const cleaned = raw.replace(/[$,%\s]/g, '');
    if (!NUMERIC_PATTERN.test(cleaned)) return null;
    const numeric = Number(cleaned);
    return fractionDigits === undefined ? String(numeric) : numeric.toFixed(fractionDigits);
  } catch (err: any) {
    throw new Error(`number normalization failed: ${err?.message}`);
  }
}

function canonicalDate(raw: string): string | null {
  try {
    const match = ISO_DATE_PATTERN.exec(raw.trim());
    if (!match) return null;
    const [, year, month, day] = match;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    const roundTrips = date.getUTCFullYear() === Number(year)
      && date.getUTCMonth() === Number(month) - 1
      && date.getUTCDate() === Number(day);
    return roundTrips ? `${year}-${month}-${day}` : null;
  } catch (err: any) {
    throw new Error(`date normalization failed: ${err?.message}`);
  }
}

/** Returns the canonical form of a typed value, or null when it does not fit the type. */
export function normalizeValue(valueType: FieldValueType, raw: string): string | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    switch (valueType) {
      case 'date':
        return canonicalDate(trimmed);
      case 'money':
        return canonicalNumber(trimmed, 2);
      case 'percent':
      case 'number':
        return canonicalNumber(trimmed);
      case 'string':
        return trimmed.replace(/\s+/g, ' ');
    }
  } catch (err: any) {
    throw new Error(`value normalization failed: ${err?.message}`);
  }
}
