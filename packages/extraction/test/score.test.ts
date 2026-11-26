import { describe, expect, it } from 'vitest';
import { estimateUsage, type ValidatedValue } from '../src';
import { scoreValues } from '../src/eval/score';

const value = (fieldKey: string, valueType: ValidatedValue['valueType'], found: string | null): ValidatedValue => ({
  fieldKey,
  valueType,
  value: found,
  evidence: found,
  gapReason: found === null ? 'Not stated.' : null,
});

describe('scoreValues', () => {
  it('compares typed values after normalization and strings without case', () => {
    const scores = scoreValues(
      [value('vendor_name', 'string', 'MERIDIAN OFFICE SUPPLIES LLC'), value('total_amount', 'money', '5230.29')],
      { vendor_name: 'Meridian Office Supplies LLC', total_amount: '5,230.29' },
    );
    expect(scores.every((score) => score.correct)).toBe(true);
  });

  it('accepts only a gap where the document has no value, and flags a guess as a hallucination', () => {
    const [gap] = scoreValues([value('median_household_income', 'money', null)], { median_household_income: null });
    const [guess] = scoreValues([value('median_household_income', 'money', '72000.00')], { median_household_income: null });
    expect(gap).toMatchObject({ correct: true, hallucinated: false });
    expect(guess).toMatchObject({ correct: false, hallucinated: true });
  });

  it('marks wrong and missing values as incorrect', () => {
    const scores = scoreValues([value('vacancy_rate', 'percent', '4.9')], { vacancy_rate: '4.2', term_months: '24' });
    expect(scores.map((score) => score.correct)).toEqual([false, false]);
  });
});

describe('estimateUsage', () => {
  it('prices known models and refuses to guess for unknown ones', () => {
    expect(estimateUsage('claude-opus-5-5', 1_000_000, 100_000).costUsd).toBeCloseTo(6);
    expect(estimateUsage('some-other-model', 1000, 1000).costUsd).toBeNull();
  });
});
