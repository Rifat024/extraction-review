import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { QUEUE_HREF, REPOSITORY_URL } from '../constants';

const STEPS = [
  {
    title: 'Upload a PDF',
    body: 'Invoices, leases and reports. The upload returns at once; a worker parses the text and asks Claude for the fields.',
  },
  {
    title: 'Every value cites its line',
    body: 'A value is kept only if its quote appears word for word in the document and states that value. Anything else is a gap, never a guess.',
  },
  {
    title: 'A person signs off',
    body: 'Approve or correct each value beside its source. When a revised PDF arrives, reviews of unchanged lines carry over.',
  },
];

function pendingSummary(pending: number | undefined): string {
  try {
    if (pending === undefined) return 'Open the review queue';
    return pending > 0 ? `Review ${pending} waiting value${pending === 1 ? '' : 's'}` : 'Open the review queue';
  } catch (err: any) {
    console.error('pending summary failed', err?.message);
    return 'Open the review queue';
  }
}

export function Landing() {
  const documents = useQuery({ queryKey: ['documents'], queryFn: api.listDocuments });
  const pending = documents.data?.reduce((total, document) => total + document.progress.pending, 0);

  return (
    <main className="landing">
      <section className="landing-hero">
        <div className="landing-copy">
          <h1>Trust a value only when you can see where it came from.</h1>
          <p className="landing-lede">
            Extraction Review reads PDFs with an LLM, ties every value to the exact line that states it, and puts a
            person in charge of what gets trusted, including when the document comes back revised.
          </p>
          <div className="landing-actions">
            <a className="button" href={QUEUE_HREF}>{pendingSummary(pending)}</a>
            <a className="button secondary" href={REPOSITORY_URL} target="_blank" rel="noreferrer">Read the code</a>
          </div>
        </div>

        <div className="demo" aria-hidden="true">
          <div className="demo-paper">
            <p className="demo-line">INVOICE</p>
            <p className="demo-line">Invoice Number: INV-2025-0847</p>
            <p className="demo-line">Issue Date: 2025-09-14</p>
            <p className="demo-line demo-target"><span>Total Due: $5,230.29</span></p>
            <p className="demo-line">Payment Terms: Net 30</p>
          </div>
          <div className="demo-card">
            <span className="demo-field">Total amount</span>
            <span className="demo-value">5230.29</span>
            <span className="demo-quote">Total Due: $5,230.29</span>
            <span className="demo-check">Approved</span>
          </div>
        </div>
      </section>

      <section className="steps">
        {STEPS.map((step, index) => (
          <article className="step" key={step.title}>
            <span className="step-number">{index + 1}</span>
            <h2>{step.title}</h2>
            <p>{step.body}</p>
          </article>
        ))}
      </section>

      <section className="landing-facts">
        <p><strong>21 of 21</strong> fields correct on the evaluation set, with no invented values.</p>
        <p><strong>Nothing lost</strong> when a worker is killed or Redis is wiped: Postgres decides, Redis only coordinates.</p>
        <p><strong>Rate limited</strong> per client, with temporary bans and a daily cap on model calls.</p>
      </section>
    </main>
  );
}
