import { EXPECTED_FIELDS } from '@lomi/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { GAP_REASONS, validateExtraction } from '../src';
import { INVOICE_V1_RAW, MARKET_REPORT_RAW } from './fixtures/raw-extractions';
import { fixtureText } from './helpers';

describe('validateExtraction', () => {
  let invoiceText: string;
  let reportText: string;

  beforeAll(async () => {
    invoiceText = await fixtureText('invoice-001.pdf');
    reportText = await fixtureText('market-report-excerpt-001.pdf');
  });

  it('keeps grounded values and normalizes them', () => {
    const values = validateExtraction(EXPECTED_FIELDS.invoice, INVOICE_V1_RAW, invoiceText);
    expect(values.every((value) => value.gapReason === null)).toBe(true);
    expect(values.find((value) => value.fieldKey === 'total_amount')?.value).toBe('5230.29');
  });

  it('turns a hallucinated quote into a gap', () => {
    const raw = { ...INVOICE_V1_RAW, total_amount: { value: '5230.29', evidence: 'Amount Payable: $5,230.29', gap_reason: null } };
    const total = validateExtraction(EXPECTED_FIELDS.invoice, raw, invoiceText).find((value) => value.fieldKey === 'total_amount');
    expect(total).toMatchObject({ value: null, gapReason: GAP_REASONS.evidenceNotInText });
  });

  it('rejects a real quote paired with a value it does not state', () => {
    const raw = { ...INVOICE_V1_RAW, total_amount: { value: '4815.00', evidence: 'Total Due: $5,230.29', gap_reason: null } };
    const total = validateExtraction(EXPECTED_FIELDS.invoice, raw, invoiceText).find((value) => value.fieldKey === 'total_amount');
    expect(total).toMatchObject({ value: null, gapReason: GAP_REASONS.valueNotInEvidence });
  });

  it('tolerates whitespace differences but not other edits', () => {
    const spaced = { ...INVOICE_V1_RAW, due_date: { value: '2025-10-14', evidence: 'Due   Date:\n2025-10-14', gap_reason: null } };
    const recased = { ...INVOICE_V1_RAW, due_date: { value: '2025-10-14', evidence: 'due date: 2025-10-14', gap_reason: null } };
    const due = (raw: typeof INVOICE_V1_RAW) =>
      validateExtraction(EXPECTED_FIELDS.invoice, raw, invoiceText).find((value) => value.fieldKey === 'due_date');
    expect(due(spaced)?.value).toBe('2025-10-14');
    expect(due(recased)?.value).toBeNull();
  });

  it('records a missing field as a gap with the model reason', () => {
    const values = validateExtraction(EXPECTED_FIELDS.market_report, MARKET_REPORT_RAW, reportText);
    const income = values.find((value) => value.fieldKey === 'median_household_income');
    expect(income).toMatchObject({ value: null, gapReason: 'Not stated in the report excerpt.' });
    expect(values.filter((value) => value.value !== null)).toHaveLength(5);
  });

  it('treats a field the model omitted as a gap', () => {
    const { vendor_name: _omitted, ...raw } = INVOICE_V1_RAW;
    const vendor = validateExtraction(EXPECTED_FIELDS.invoice, raw, invoiceText).find((value) => value.fieldKey === 'vendor_name');
    expect(vendor).toMatchObject({ value: null, gapReason: GAP_REASONS.notReturned });
  });

  it('rejects malformed typed values', () => {
    const raw = { ...INVOICE_V1_RAW, issue_date: { value: 'September 14', evidence: 'Issue Date: 2025-09-14', gap_reason: null } };
    const issue = validateExtraction(EXPECTED_FIELDS.invoice, raw, invoiceText).find((value) => value.fieldKey === 'issue_date');
    expect(issue).toMatchObject({ value: null, gapReason: GAP_REASONS.invalidFormat });
  });
});
