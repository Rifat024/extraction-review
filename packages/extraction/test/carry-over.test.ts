import { EXPECTED_FIELDS } from '@lomi/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { compareWithBase, validateExtraction } from '../src';
import { INVOICE_V1_RAW, INVOICE_V2_RAW } from './fixtures/raw-extractions';
import { fixtureText } from './helpers';

describe('compareWithBase on the revised invoice', () => {
  let versionOneText: string;
  let versionTwoText: string;

  beforeAll(async () => {
    versionOneText = await fixtureText('invoice-001.pdf');
    versionTwoText = await fixtureText('invoice-001.v2.pdf');
  });

  it('flags exactly the two fields the revision changed, despite different quoting and casing', () => {
    const base = validateExtraction(EXPECTED_FIELDS.invoice, INVOICE_V1_RAW, versionOneText);
    const current = validateExtraction(EXPECTED_FIELDS.invoice, INVOICE_V2_RAW, versionTwoText);
    const comparisons = Object.fromEntries(current.map((value) => {
      const previous = base.find((candidate) => candidate.fieldKey === value.fieldKey) ?? null;
      return [value.fieldKey, compareWithBase(value.valueType, value, previous, versionTwoText)];
    }));
    expect(comparisons).toEqual({
      invoice_number: 'unchanged',
      issue_date: 'unchanged',
      due_date: 'changed',
      vendor_name: 'unchanged',
      total_amount: 'changed',
    });
  });

  it('treats the same value whose supporting passage disappeared as changed', () => {
    const base = { value: '4815.00', evidence: 'Subtotal: $4,815.00' };
    expect(compareWithBase('money', { value: '4815.00', evidence: 'Subtotal: $4,815.00' }, base, versionTwoText)).toBe('changed');
  });

  it('treats a gap that stays a gap as unchanged and a first version as first_version', () => {
    expect(compareWithBase('string', { value: null, evidence: null }, { value: null, evidence: null }, versionTwoText)).toBe('unchanged');
    expect(compareWithBase('string', { value: '1', evidence: 'x' }, null, versionTwoText)).toBe('first_version');
  });
});
