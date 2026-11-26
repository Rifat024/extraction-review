import { PDFParse } from 'pdf-parse';
import { ExtractionError } from './errors';

export function normalizeWhitespace(text: string): string {
  try {
    return text.replace(/\s+/g, ' ').trim();
  } catch (err: any) {
    throw new ExtractionError('parse', `whitespace normalization failed: ${err?.message}`);
  }
}

export function containsVerbatim(documentText: string, quote: string): boolean {
  try {
    const normalizedQuote = normalizeWhitespace(quote);
    if (!normalizedQuote) return false;
    return normalizeWhitespace(documentText).includes(normalizedQuote);
  } catch (err: any) {
    throw new ExtractionError('parse', `verbatim check failed: ${err?.message}`);
  }
}

export async function parsePdfText(fileData: Uint8Array): Promise<string> {
  let parser: PDFParse | null = null;
  try {
    parser = new PDFParse({ data: fileData });
    const result = await parser.getText();
    const text = result.text.trim();
    if (!text) throw new ExtractionError('parse', 'PDF contains no extractable text');
    return text;
  } catch (err: any) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError('parse', `PDF could not be parsed: ${err?.message}`);
  } finally {
    await parser?.destroy().catch(() => undefined);
  }
}
