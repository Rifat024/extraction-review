import { DOCUMENT_TYPES, type DocumentType } from '@lomi/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { DOCUMENT_TYPE_LABELS } from '../constants';
import { documentHref, navigateTo } from '../hooks';

export function UploadForm() {
  const queryClient = useQueryClient();
  const [documentType, setDocumentType] = useState<DocumentType>('invoice');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const upload = useMutation({
    mutationFn: (selected: File) => api.uploadDocument(documentType, selected, title),
    onSuccess: async (summary) => {
      try {
        await queryClient.invalidateQueries({ queryKey: ['documents'] });
        navigateTo(documentHref(summary.id));
      } catch (err: any) {
        console.error('post-upload navigation failed', err?.message);
      }
    },
  });

  const onSubmit = (event: FormEvent) => {
    try {
      event.preventDefault();
      if (file) upload.mutate(file);
    } catch (err: any) {
      console.error('upload submit failed', err?.message);
    }
  };

  return (
    <form className="upload" onSubmit={onSubmit}>
      <select value={documentType} onChange={(event) => setDocumentType(event.target.value as DocumentType)} aria-label="Document type">
        {DOCUMENT_TYPES.map((type) => <option key={type} value={type}>{DOCUMENT_TYPE_LABELS[type]}</option>)}
      </select>
      <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title (optional)" aria-label="Title" />
      <input type="file" accept="application/pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} aria-label="PDF file" />
      <button type="submit" disabled={!file || upload.isPending}>{upload.isPending ? 'Uploading…' : 'Upload PDF'}</button>
      {upload.isError && <span className="error">{upload.error.message}</span>}
    </form>
  );
}
