import type { ValueView } from '@lomi/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { ReviewBadge } from './StatusBadge';

interface ValueCardProps {
  documentId: string;
  value: ValueView;
  reviewable: boolean;
  selected: boolean;
  onSelect: () => void;
}

function fieldLabel(field: string): string {
  try {
    return field.replace(/_/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase());
  } catch (err: any) {
    console.error('field label failed', err?.message);
    return field;
  }
}

function reviewSummary(review: ValueView['latestReview']): string {
  try {
    if (!review) return 'not reviewed';
    const base = review.action === 'correct' ? `corrected to ${review.correctedValue}` : 'approved';
    return review.note ? `${base} — “${review.note}”` : base;
  } catch (err: any) {
    console.error('review summary failed', err?.message);
    return '';
  }
}

export function ValueCard({ documentId, value, reviewable, selected, onSelect }: ValueCardProps) {
  const queryClient = useQueryClient();
  const [correcting, setCorrecting] = useState(false);
  const [correction, setCorrection] = useState(value.effectiveValue ?? '');
  const [note, setNote] = useState('');
  const review = useMutation({
    mutationFn: (input: { action: 'approve' | 'correct'; value?: string; note?: string }) =>
      api.review(value.id, input.action, input.value, input.note),
    onSuccess: async () => {
      try {
        setCorrecting(false);
        setNote('');
        await queryClient.invalidateQueries({ queryKey: ['document', documentId] });
        await queryClient.invalidateQueries({ queryKey: ['documents'] });
      } catch (err: any) {
        console.error('refresh after review failed', err?.message);
      }
    },
  });

  const onCorrect = (event: FormEvent) => {
    try {
      event.preventDefault();
      review.mutate({ action: 'correct', value: correction, note: note || undefined });
    } catch (err: any) {
      console.error('correction submit failed', err?.message);
    }
  };

  const corrected = value.latestReview?.action === 'correct';
  return (
    <article className={`value-card ${selected ? 'selected' : ''} state-${value.reviewState}`} onClick={onSelect}>
      <header>
        <div className="field-heading">
          <h3>{fieldLabel(value.field)}</h3>
          <span className="type-chip">{value.valueType}</span>
        </div>
        <div className="badges">
          {value.comparison === 'changed' && <span className="badge changed">Changed in this version</span>}
          <ReviewBadge state={value.reviewState} />
        </div>
      </header>

      {value.isGap && !corrected ? (
        <p className="gap"><strong>Not found.</strong> {value.gapReason}</p>
      ) : (
        <p className="value">
          {value.effectiveValue}
          {corrected && value.value !== null && <span className="muted"> (extracted: {value.value})</span>}
          {corrected && value.value === null && <span className="muted"> (supplied by reviewer)</span>}
        </p>
      )}

      {value.evidence && <blockquote className="evidence"><mark>{value.evidence}</mark></blockquote>}

      {value.reviewState === 'carried_over' && value.latestReview && (
        <p className="meta">Review carried over from v{value.latestReview.carriedFromVersion}: {reviewSummary(value.latestReview)}</p>
      )}
      {value.reviewState !== 'carried_over' && value.latestReview && (
        <p className="meta">Review: {reviewSummary(value.latestReview)}</p>
      )}

      {value.comparison === 'changed' && value.previous && (
        <div className="previous">
          <span className="previous-label">v{value.previous.versionNumber}</span>
          <span>{value.previous.value ?? <em>not found</em>}</span>
          {value.previous.evidence && <span className="muted">from “{value.previous.evidence}”</span>}
          <span className="muted">{reviewSummary(value.previous.latestReview)}</span>
        </div>
      )}

      {reviewable && (
        <div className="actions" onClick={(event) => event.stopPropagation()}>
          {!correcting && (
            <>
              <button type="button" onClick={() => review.mutate({ action: 'approve' })} disabled={review.isPending}>
                {value.isGap ? 'Confirm not present' : 'Approve'}
              </button>
              <button type="button" className="secondary" onClick={() => setCorrecting(true)}>Correct</button>
            </>
          )}
          {correcting && (
            <form className="correction" onSubmit={onCorrect}>
              <input value={correction} onChange={(event) => setCorrection(event.target.value)} placeholder={`Correct ${value.valueType}`} aria-label="Corrected value" autoFocus />
              <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note (optional)" aria-label="Note" />
              <button type="submit" disabled={!correction.trim() || review.isPending}>Save correction</button>
              <button type="button" className="secondary" onClick={() => setCorrecting(false)}>Cancel</button>
            </form>
          )}
          {review.isError && <span className="error">{review.error.message}</span>}
        </div>
      )}
    </article>
  );
}
