import type { ApiErrorBody, DocumentDetail, DocumentSummary, DocumentType, ReviewAction, ValueView, VersionText } from '@lomi/contracts';
import { API_BASE } from './constants';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    const response = await fetch(`${API_BASE}${path}`, init);
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
      throw new ApiError(response.status, body?.code ?? 'HTTP_ERROR', body?.message ?? response.statusText);
    }
    return (await response.json()) as T;
  } catch (err: any) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the API.');
  }
}

async function jsonPost<T>(path: string, body: unknown): Promise<T> {
  try {
    return await request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch (err: any) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, 'CLIENT_ERROR', 'The request could not be sent.');
  }
}

async function formPost<T>(path: string, fields: Record<string, string | File>): Promise<T> {
  try {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return await request<T>(path, { method: 'POST', body: form });
  } catch (err: any) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, 'CLIENT_ERROR', 'The upload could not be sent.');
  }
}

export const api = {
  listDocuments: () => request<DocumentSummary[]>('/documents'),
  getDocument: (id: string, version?: number) =>
    request<DocumentDetail>(`/documents/${encodeURIComponent(id)}${version ? `?version=${version}` : ''}`),
  getVersionText: (id: string, version: number) =>
    request<VersionText>(`/documents/${encodeURIComponent(id)}/versions/${version}/text`),
  uploadDocument: (type: DocumentType, file: File, title: string) =>
    formPost<DocumentSummary>('/documents', title.trim() ? { type, title: title.trim(), file } : { type, file }),
  uploadVersion: (id: string, file: File) =>
    formPost<DocumentSummary>(`/documents/${encodeURIComponent(id)}/versions`, { file }),
  retry: (id: string) => jsonPost<DocumentSummary>(`/documents/${encodeURIComponent(id)}/retry`, {}),
  review: (valueId: string, action: ReviewAction, value?: string, note?: string) =>
    jsonPost<ValueView>(`/values/${encodeURIComponent(valueId)}/review`, { action, value, note }),
};
