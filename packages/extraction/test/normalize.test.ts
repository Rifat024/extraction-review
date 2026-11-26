import { describe, expect, it } from 'vitest';
import { normalizeValue } from '@lomi/contracts';
import { valueSupportedByEvidence } from '../src';

describe('normalizeValue', () => {
  it.each([
    ['money', '$2,350.00', '2350.00'],
    ['money', '1985', '1985.00'],
    ['percent', '4.2%', '4.2'],
    ['number', '24', '24'],
    ['date', '2025-03-01', '2025-03-01'],
    ['date', '2025-02-30', null],
    ['date', 'March 1, 2025', null],
    ['string', '  Dana   Okafor ', 'Dana Okafor'],
  ] as const)('%s %s -> %s', (valueType, raw, expected) => {
    expect(normalizeValue(valueType, raw)).toBe(expected);
  });
});

describe('valueSupportedByEvidence', () => {
  it('matches written-out dates and numbers in the evidence', () => {
    expect(valueSupportedByEvidence('date', '2025-03-01', 'commencing on March 1, 2025')).toBe(true);
    expect(valueSupportedByEvidence('number', '24', 'twenty-four (24) months')).toBe(true);
    expect(valueSupportedByEvidence('money', '2350.00', 'monthly rent of $2,350.00')).toBe(true);
  });

  it('rejects values the evidence does not state', () => {
    expect(valueSupportedByEvidence('date', '2025-03-02', 'commencing on March 1, 2025')).toBe(false);
    expect(valueSupportedByEvidence('money', '75.00', 'monthly rent of $2,350.00')).toBe(false);
    expect(valueSupportedByEvidence('string', 'Harborview Residential LP', 'Dana Okafor ("Tenant")')).toBe(false);
  });
});
