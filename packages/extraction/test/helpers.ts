import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePdfText } from '../src';

export function fixtureText(fileName: string): Promise<string> {
  const filePath = join(__dirname, '../../../fixtures/documents', fileName);
  return parsePdfText(new Uint8Array(readFileSync(filePath)));
}
