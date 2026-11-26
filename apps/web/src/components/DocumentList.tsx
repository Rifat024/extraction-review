import type { DocumentSummary } from '@lomi/contracts';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { DOCUMENT_TYPE_LABELS, IN_PROGRESS_STATUSES } from '../constants';
import { documentHref, navigateTo, pollWhileBusy } from '../hooks';
import { ProgressBar } from './ProgressBar';
import { StatusBadge } from './StatusBadge';
import { UploadForm } from './UploadForm';

function queueHeadline(documents: DocumentSummary[]): { headline: string; detail: string } {
  try {
    const pending = documents.reduce((total, document) => total + document.progress.pending, 0);
    const waiting = documents.filter((document) => document.progress.pending > 0).length;
    const working = documents.filter((document) => IN_PROGRESS_STATUSES.includes(document.status)).length;
    const detail = working > 0 ? `${working} still extracting.` : 'Nothing is extracting right now.';
    if (pending === 0) return { headline: 'Every extracted value has been reviewed.', detail };
    return {
      headline: `${pending} value${pending === 1 ? '' : 's'} across ${waiting} document${waiting === 1 ? '' : 's'} need${pending === 1 ? 's' : ''} your review.`,
      detail,
    };
  } catch (err: any) {
    console.error('queue headline failed', err?.message);
    return { headline: 'Review queue', detail: '' };
  }
}

export function DocumentList() {
  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: api.listDocuments,
    refetchInterval: (query) => pollWhileBusy(query.state.data?.map((document) => document.status) ?? []),
  });
  const summary = documents.data ? queueHeadline(documents.data) : null;

  return (
    <main className="page">
      <section className="hero">
        <div className="hero-copy">
          <h1>{summary?.headline ?? 'Loading the review queue…'}</h1>
          {summary && <p className="hero-detail">{summary.detail} Each value is shown beside the exact line it came from.</p>}
        </div>
        <UploadForm />
      </section>

      <section className="panel">
        <h2>Documents</h2>
        {documents.isError && <p className="error">{documents.error.message}</p>}
        {documents.data?.length === 0 && <p className="muted">No documents yet. Drop a PDF above to start.</p>}
        {documents.data !== undefined && documents.data.length > 0 && (
          <table className="documents">
            <thead>
              <tr><th>Document</th><th>Type</th><th>Version</th><th>Status</th><th>To review</th><th>Progress</th></tr>
            </thead>
            <tbody>
              {documents.data.map((document) => (
                <tr key={document.id} onClick={() => navigateTo(documentHref(document.id))}>
                  <td><a href={documentHref(document.id)} className="document-title">{document.title}</a></td>
                  <td className="muted">{DOCUMENT_TYPE_LABELS[document.type]}</td>
                  <td><span className="version-chip">v{document.currentVersion.versionNumber}</span></td>
                  <td><StatusBadge status={document.status} /></td>
                  <td>{document.progress.pending > 0 ? <span className="count-chip">{document.progress.pending}</span> : <span className="muted">None</span>}</td>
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
