import { duration, formatAge, formatWhen } from '@/lib/cards';
import type { PulseCard } from '@/types';
import { STATUS_LABELS } from '@/types';

export function StatusCard({ card, now }: { card: PulseCard; now: Date }) {
  const problem = card.status !== 'green';
  return (
    <article className={`status-card status-${card.status}`}>
      <div className="status-card-top">
        <span className={`status-dot status-dot-${card.status}`} aria-hidden="true" />
        <h3 className="status-title">{card.title}</h3>
        <span className={`status-badge status-badge-${card.status}`}>{STATUS_LABELS[card.status]}</span>
      </div>
      <p className="status-note">{card.note}</p>
      {problem && (
        <p className="status-fix">
          <span>{card.reach}</span>
          {card.reportedAt && <span><b>{duration(card.reportedAt, card.updatedAt)}</b> from report to fix</span>}
          {card.confirmed === false && <span className="unconfirmed">Fix is live, not yet confirmed on that device</span>}
        </p>
      )}
      <div className="status-meta">
        <time dateTime={card.updatedAt}>{problem ? 'fixed ' : ''}{formatWhen(card.updatedAt)} · {formatAge(card.updatedAt, now)}</time>
        {card.version && <span>{card.version}</span>}
      </div>
    </article>
  );
}
