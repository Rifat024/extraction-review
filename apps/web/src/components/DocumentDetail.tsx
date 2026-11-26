import type { ExtractionUsageView, ValueView } from '@lomi/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { api } from '../api';
import { DOCUMENT_TYPE_LABELS, QUEUE_HREF } from '../constants';
import { documentHref, navigateTo, pollWhileBusy } from '../hooks';
import { DocumentText } from './DocumentText';
import { ProgressBar } from './ProgressBar';
import { StatusBadge } from './StatusBadge';
import { ValueCard } from './ValueCard';

function formatUsage(usage: ExtractionUsageView): string {
  try {
    const tokens = (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
    const cost = usage.costUsd === null ? 'cost unknown' : 'USD ' + usage.costUsd.toFixed(4);
    return `${usage.model ?? 'model unknown'}, ${tokens.toLocaleString()} tokens, ${cost}`;
  } catch (err: any) {
    console.error('usage formatting failed', err?.message);
    return '';
  }
}

interface DocumentDetailProps {
  documentId: string;
  version: number | undefined;
}

export function DocumentDetail({ documentId, version }: DocumentDetailProps) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ['document', documentId, version ?? 'current'],
    queryFn: () => api.getDocument(documentId, version),
    refetchInterval: (query) =>
      pollWhileBusy(query.state.data ? [query.state.data.viewedVersion.status, query.state.data.status] : []),
  });
  const refresh = async () => {
    try {
      await queryClient.invalidateQueries({ queryKey: ['document', documentId] });
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
    } catch (err: any) {
      console.error('refresh failed', err?.message);
    }
  };
  const uploadVersion = useMutation({
    mutationFn: (file: File) => api.uploadVersion(documentId, file),
    onSuccess: async () => {
      try {
        navigateTo(documentHref(documentId));
        await refresh();
      } catch (err: any) {
        console.error('post-upload refresh failed', err?.message);
      }
    },
  });
  const retry = useMutation({ mutationFn: () => api.retry(documentId), onSuccess: refresh });

  const onVersionFile = (event: ChangeEvent<HTMLInputElement>) => {
    try {
      const file = event.target.files?.[0];
      if (file) uploadVersion.mutate(file);
      event.target.value = '';
    } catch (err: any) {
      console.error('version upload failed', err?.message);
    }
  };

  if (detail.isPending) return <main className="page"><p className="muted">Loading…</p></main>;
  if (detail.isError) return <main className="page"><p className="error">{detail.error.message}</p><a href={QUEUE_HREF}>Back to the review queue</a></main>;

  const data = detail.data;
  const viewed = data.viewedVersion;
  const isCurrent = viewed.versionNumber === data.currentVersion.versionNumber;
  const reviewable = isCurrent && viewed.status === 'extracted';
  const needsAttention = data.values.filter((value) => value.reviewState === 'pending');
  const reviewed = data.values.filter((value) => value.reviewState !== 'pending');
  const selected = data.values.find((value) => value.id === selectedId) ?? needsAttention[0] ?? data.values[0] ?? null;
  const gapCount = needsAttention.filter((value) => value.isGap).length;
  const changedCount = needsAttention.filter((value) => value.comparison === 'changed').length;

  const renderCards = (values: ValueView[]) => values.map((value) => (
    <ValueCard
      key={value.id}
      documentId={documentId}
      value={value}
      reviewable={reviewable}
      selected={selected?.id === value.id}
      onSelect={() => setSelectedId(value.id)}
    />
  ));

  return (
    <main className="page">
      <a href={QUEUE_HREF} className="back">Back to the review queue</a>
      <header className="detail-header">
        <div>
          <h1>{data.title}</h1>
          <p className="muted">{DOCUMENT_TYPE_LABELS[data.type]}, document {data.id}</p>
        </div>
        <div className="detail-controls">
          <label className="version-select">
            Version
            <select value={viewed.versionNumber} onChange={(event) => navigateTo(documentHref(documentId, Number(event.target.value)))}>
              {data.versions.map((item) => (
                <option key={item.id} value={item.versionNumber}>
                  v{item.versionNumber}{item.versionNumber === data.currentVersion.versionNumber ? ' (current)' : ''}, {item.status}
                </option>
              ))}
            </select>
          </label>
          <label className="button secondary upload-version">
            {uploadVersion.isPending ? 'Uploading…' : 'Upload new version'}
            <input type="file" accept="application/pdf" hidden onChange={onVersionFile} />
          </label>
        </div>
      </header>
      {uploadVersion.isError && <p className="error">{uploadVersion.error.message}</p>}

      <section className={`summary status-${viewed.status}`}>
        <StatusBadge status={viewed.status} />
        {!isCurrent && <span className="notice">Viewing v{viewed.versionNumber}, an earlier version. Reviews happen on the current version.</span>}
        {viewed.status === 'queued' && <span>Waiting for a worker{viewed.failureReason ? ` — last attempt: ${viewed.failureReason}` : ''}…</span>}
        {viewed.status === 'extracting' && <span>Extracting values with the LLM (attempt {viewed.attempts})…</span>}
        {viewed.status === 'superseded' && <span>A newer version arrived before this one finished extracting, so it was not extracted.</span>}
        {viewed.status === 'failed' && (
          <>
            <span className="error">{viewed.failureReason}</span>
            {isCurrent && <button type="button" onClick={() => retry.mutate()} disabled={retry.isPending}>Retry extraction</button>}
            {retry.isError && <span className="error">{retry.error.message}</span>}
          </>
        )}
        {viewed.status === 'extracted' && isCurrent && (
          <span className={needsAttention.length > 0 ? 'attention' : 'done'}>
            {needsAttention.length > 0
              ? `${needsAttention.length} value${needsAttention.length === 1 ? '' : 's'} need your review`
                + `${changedCount ? `, ${changedCount} changed since v${viewed.baseVersionNumber}` : ''}`
                + `${gapCount ? `, ${gapCount} not found in the document` : ''}`
              : 'All values reviewed'}
          </span>
        )}
        {viewed.extraction && <span className="meta usage">{formatUsage(viewed.extraction)}</span>}
        {isCurrent && <ProgressBar progress={data.progress} />}
      </section>

      {data.values.length > 0 && (
        <div className="review-layout">
          <div className="values">
            {needsAttention.length > 0 && <h2>Needs review</h2>}
            {renderCards(needsAttention)}
            {reviewed.length > 0 && <h2>Reviewed</h2>}
            {renderCards(reviewed)}
          </div>
          <aside className="source">
            <h2>Document text (v{viewed.versionNumber})</h2>
            <DocumentText
              documentId={documentId}
              versionNumber={viewed.versionNumber}
              quote={selected?.evidence ?? null}
              ready={viewed.status === 'extracted'}
            />
          </aside>
        </div>
      )}
    </main>
  );
}
