import type { FieldDefinition } from '@lomi/contracts';
import { z } from 'zod';
import type { ExtractionRequest } from './extraction.interfaces';

const fieldResultSchema = z.object({
  value: z.string().nullable(),
  evidence: z.string().nullable(),
  gap_reason: z.string().nullable(),
});

export function buildOutputSchema(fields: FieldDefinition[]) {
  try {
    const shape = Object.fromEntries(fields.map((definition) => [definition.field, fieldResultSchema]));
    return z.object(shape);
  } catch (err: any) {
    throw new Error(`output schema build failed: ${err?.message}`);
  }
}

export function buildUserPrompt(request: ExtractionRequest): string {
  try {
    const fieldList = request.fields
      .map((definition) => `- ${definition.field} (${definition.type})`)
      .join('\n');
    return [
      `Document type: ${request.documentType}`,
      '',
      'Fields to extract:',
      fieldList,
      '',
      '<document>',
      request.documentText,
      '</document>',
    ].join('\n');
  } catch (err: any) {
    throw new Error(`prompt build failed: ${err?.message}`);
  }
}
