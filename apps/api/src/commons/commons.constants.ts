export const API_CONFIG = Symbol('API_CONFIG');
export const EXTRACTION_QUEUE = Symbol('EXTRACTION_QUEUE');

export const ERROR_MESSAGES: Record<string, string> = {
  DOCUMENT_NOT_FOUND: 'Document not found.',
  VERSION_NOT_FOUND: 'Document version not found.',
  VALUE_NOT_FOUND: 'Value not found.',
  FILE_REQUIRED: 'A PDF file is required in the "file" field.',
  FILE_NOT_PDF: 'The uploaded file is not a PDF.',
  CONCURRENT_UPLOAD: 'Another version of this document was uploaded at the same time. Retry the upload.',
  NOT_RETRYABLE: 'Only a failed current version can be retried.',
  VALUE_NOT_CURRENT: 'Only values of the current, extracted version can be reviewed.',
  CORRECTION_VALUE_REQUIRED: 'A correction needs a value.',
  CORRECTION_VALUE_INVALID: 'The corrected value does not match the field type.',
  ID_INVALID: 'The id in the URL is not valid.',
  RATE_LIMITED: 'Too many requests. Slow down and try again shortly.',
  IP_BLOCKED: 'Requests from this address are temporarily blocked.',
  PAYLOAD_TOO_LARGE: 'The request body or file is too large.',
  UNHEALTHY: 'The service cannot reach its database.',
  INTERNAL_ERROR: 'Something went wrong.',
};
