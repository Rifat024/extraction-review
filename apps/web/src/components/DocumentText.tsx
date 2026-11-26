import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api } from '../api';
import { findQuoteRange } from '../highlight';

interface DocumentTextProps {
  documentId: string;
  versionNumber: number;
  quote: string | null;
  ready: boolean;
}

export function DocumentText({ documentId, versionNumber, quote, ready }: DocumentTextProps) {
  const highlightRef = useRef<HTMLElement | null>(null);
  const text = useQuery({
    queryKey: ['text', documentId, versionNumber],
    queryFn: () => api.getVersionText(documentId, versionNumber),
    enabled: ready,
  });

  useEffect(() => {
    try {
      highlightRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (err: any) {
      console.error('scroll to quote failed', err?.message);
    }
  }, [quote, text.data]);

  if (!ready) return <p className="muted">Text appears once the PDF has been parsed.</p>;
  if (text.isPending) return <p className="muted">Loading text…</p>;
  if (text.isError) return <p className="error">{text.error.message}</p>;
  const content = text.data.text ?? '';
  const range = findQuoteRange(content, quote);
  return (
    <pre className="document-text">
      {range ? (
        <>
          {content.slice(0, range[0])}
          <mark ref={highlightRef} key={`${range[0]}-${range[1]}`} className="sweep">{content.slice(range[0], range[1])}</mark>
          {content.slice(range[1])}
        </>
      ) : content}
    </pre>
  );
}
