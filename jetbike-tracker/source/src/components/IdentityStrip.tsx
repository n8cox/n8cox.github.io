import { formatAge } from '@/lib/cards';
import type { LiveCheck } from '@/hooks/useProduction';
import { GAME } from '@/hooks/useProduction';

/** Pulse Board's strip. Its badge counted cards; this one says whether the game answers right now. */
export function IdentityStrip({ live, now }: { live: LiveCheck; now: Date }) {
  const word = live.state === 'up' ? 'Site is up' : live.state === 'down' ? 'No answer' : 'Checking';
  const tone = live.state === 'up' ? 'green' : live.state === 'down' ? 'red' : 'idle';
  return (
    <header className="identity-strip">
      <div className="identity-main">
        <a className="product-label" href="../#jetbike">&larr; n8cox.github.io</a>
        <span className="identity-name">Pulse Board</span>
      </div>
      <div className="identity-actions">
        <span className="adapter-badge" role="status">
          <span className={`status-dot status-dot-${tone}`} aria-hidden="true" />
          {word}{live.version && <span className="live-version">{live.version}</span>}
        </span>
        {live.at && <span className="checked">checked {formatAge(live.at, now)}</span>}
        <a className="refresh-btn" href={GAME}>Play it</a>
      </div>
    </header>
  );
}
