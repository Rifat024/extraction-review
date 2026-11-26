import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { DOCUMENT_TYPE_LABELS } from '../constants';
import { documentHref, navigateTo, pollWhileBusy } from '../hooks';
import { ProgressBar } from './ProgressBar';
import { StatusBadge } from './StatusBadge';
import { UploadForm } from './UploadForm';

export function DocumentList() {
  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: api.listDocuments,
    refetchInterval: (query) => pollWhileBusy(query.state.data?.map((document) => document.status) ?? []),
  });

  return (
    <main className="page">
      <section className="panel">
        <h2>Upload a document</h2>
        <UploadForm />
      </section>
      <section className="panel">
        <h2>Documents</h2>
        {documents.isPending && <p className="muted">Loading…</p>}
        {documents.isError && <p className="error">{documents.error.message}</p>}
        {documents.data && documents.data.length === 0 && <p className="muted">No documents yet.</p>}
        {documents.data && documents.data.length > 0 && (
          <table className="documents">
            <thead>
              <tr><th>Document</th><th>Type</th><th>Version</th><th>Status</th><th>Needs review</th><th>Progress</th></tr>
            </thead>
            <tbody>
              {documents.data.map((document) => (
                <tr key={document.id} onClick={() => navigateTo(documentHref(document.id))}>
                  <td><a href={documentHref(document.id)}>{document.title}</a></td>
                  <td>{DOCUMENT_TYPE_LABELS[document.type]}</td>
                  <td>v{document.currentVersion.versionNumber}</td>
                  <td><StatusBadge status={document.status} /></td>
                  <td>{document.progress.pending > 0 ? <strong className="attention">{document.progress.pending}</strong> : <span className="muted">0</span>}</td>
                  <td><ProgressBar progress={document.progress} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
