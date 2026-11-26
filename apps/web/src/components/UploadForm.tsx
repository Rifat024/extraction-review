import { DOCUMENT_TYPES, type DocumentType } from '@lomi/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { api } from '../api';
import { DOCUMENT_TYPE_LABELS } from '../constants';
import { documentHref, navigateTo } from '../hooks';

export function UploadForm() {
  const queryClient = useQueryClient();
  const [documentType, setDocumentType] = useState<DocumentType>('invoice');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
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

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    try {
      setFile(event.target.files?.[0] ?? null);
    } catch (err: any) {
      console.error('file selection failed', err?.message);
    }
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    try {
      event.preventDefault();
      setDragging(false);
      const dropped = event.dataTransfer.files[0];
      if (dropped) setFile(dropped);
    } catch (err: any) {
      console.error('file drop failed', err?.message);
    }
  };

  const onDragOver = (event: DragEvent<HTMLLabelElement>) => {
    try {
      event.preventDefault();
      setDragging(true);
    } catch (err: any) {
      console.error('drag handling failed', err?.message);
    }
  };

  return (
    <form className="upload" onSubmit={onSubmit}>
      <label
        className={`dropzone ${dragging ? 'dragging' : ''} ${file ? 'chosen' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input type="file" accept="application/pdf" onChange={onPick} aria-label="PDF file" />
        <span className="dropzone-title">{file ? file.name : 'Drop a PDF here'}</span>
        <span className="dropzone-hint">{file ? 'Ready to extract' : 'or click to choose one'}</span>
      </label>
      <div className="upload-fields">
        <select value={documentType} onChange={(event) => setDocumentType(event.target.value as DocumentType)} aria-label="Document type">
          {DOCUMENT_TYPES.map((type) => <option key={type} value={type}>{DOCUMENT_TYPE_LABELS[type]}</option>)}
        </select>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title (optional)" aria-label="Title" />
        <button type="submit" disabled={!file || upload.isPending}>{upload.isPending ? 'Uploading…' : 'Extract values'}</button>
      </div>
      {upload.isError && <p className="error">{upload.error.message}</p>}
    </form>
  );
}
