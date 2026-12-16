import { useState } from 'react';
import { StatusCard } from '@/components/StatusCard';
import { sortCards, statusTally } from '@/lib/cards';
import type { PulseCard, PulseStatus } from '@/types';

const NAMES: Record<PulseStatus, string> = { red: 'Show-stoppers', amber: 'Bugs', green: 'Updates' };

export function Board({ cards, now }: { cards: PulseCard[]; now: Date }) {
  const [filter, setFilter] = useState<PulseStatus | null>(null);
  const shown = sortCards(filter ? cards.filter((c) => c.status === filter) : cards);
  return (
    <section className="board" aria-labelledby="board-title">
      <header className="board-header">
        <h2 id="board-title">The log</h2>
        <div className="filters" role="group" aria-label="Show">
          <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)}>All {cards.length}</button>
          {statusTally(cards).map(({ status, count }) => (
            <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)}>
              <span className={`status-dot status-dot-${status}`} aria-hidden="true" />
              {NAMES[status]} {count}
            </button>
          ))}
        </div>
        <span className="board-order">newest first</span>
      </header>
      <div className="board-grid">
        {shown.map((card) => <StatusCard key={card.id} card={card} now={now} />)}
      </div>
    </section>
  );
}
