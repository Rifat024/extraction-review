import { describe, expect, it } from 'vitest';
import { findQuoteRange } from '../src/highlight';

describe('findQuoteRange', () => {
  const text = 'RENT. Tenant shall pay Landlord monthly rent of $2,350.00, due on\nthe first day';

  it('finds a quote across a line break', () => {
    const range = findQuoteRange(text, 'rent of $2,350.00, due on the first day');
    expect(range && text.slice(...range)).toBe('rent of $2,350.00, due on\nthe first day');
  });

  it('returns null for a quote that is not in the text or is empty', () => {
    expect(findQuoteRange(text, 'rent of $2,450.00')).toBeNull();
    expect(findQuoteRange(text, null)).toBeNull();
  });
});
