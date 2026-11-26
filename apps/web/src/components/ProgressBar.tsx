import type { ProgressCounts } from '@lomi/contracts';

export function ProgressBar({ progress }: { progress: ProgressCounts }) {
  if (progress.total === 0) return <span className="muted">—</span>;
  const segments = [
    { key: 'approved', count: progress.approved, label: 'approved' },
    { key: 'corrected', count: progress.corrected, label: 'corrected' },
    { key: 'carried', count: progress.carriedOver, label: 'carried over' },
  ];
  const reviewed = progress.total - progress.pending;
  const title = segments.map((segment) => `${segment.count} ${segment.label}`).concat(`${progress.pending} pending`).join(', ');
  return (
    <div className="progress" title={title}>
      <div className="progress-track">
        {segments.map((segment) => (
          <div key={segment.key} className={`progress-${segment.key}`} style={{ width: `${(segment.count / progress.total) * 100}%` }} />
        ))}
      </div>
      <span className="progress-label">{reviewed}/{progress.total} reviewed</span>
    </div>
  );
}
