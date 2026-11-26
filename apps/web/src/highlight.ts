function escapeRegExp(text: string): string {
  try {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  } catch (err: any) {
    console.error('regex escape failed', err?.message);
    return '';
  }
}

/**
 * Locates a quote in the document text the same way the backend validates it: exact
 * characters, with any run of whitespace treated as equal.
 */
export function findQuoteRange(text: string, quote: string | null): [number, number] | null {
  try {
    const words = quote?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (words.length === 0) return null;
    const pattern = new RegExp(words.map(escapeRegExp).join('\\s+'));
    const match = pattern.exec(text);
    return match ? [match.index, match.index + match[0].length] : null;
  } catch (err: any) {
    console.error('quote lookup failed', err?.message);
    return null;
  }
}
