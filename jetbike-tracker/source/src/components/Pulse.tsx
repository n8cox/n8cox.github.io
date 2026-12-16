import { useState } from 'react';
import { dayLabel, dayOf, days } from '@/lib/cards';
import type { PulseCard, Release } from '@/types';

const WINDOW = 21;

/** Releases per day, with the days a show-stopper was live marked above the bar. */
export function Pulse({ releases, cards, now }: { releases: Release[]; cards: PulseCard[]; now: Date }) {
  const [active, setActive] = useState<string | null>(null);
  const range = days(dayOf(releases[0].at), dayOf(now)).slice(-WINDOW);
  const rows = range.map((day) => ({
    day,
    count: releases.filter((r) => dayOf(r.at) === day).length,
    stops: cards.filter((c) => c.status === 'red' && dayOf(c.reportedAt ?? c.updatedAt) === day),
  }));
  const max = Math.max(...rows.map((r) => r.count), 1);
  const busiest = rows.find((r) => r.count === max)?.day;
  const top = Math.ceil(max / 10) * 10;

  return (
    <section className="pulse" aria-labelledby="pulse-title">
      <header className="board-header">
        <h2 id="pulse-title">Releases per day</h2>
        <span className="key"><span className="stop-mark" aria-hidden="true">&#10005;</span> show-stopper reported</span>
      </header>
      <div className="plot">
        {[top, top / 2].map((v) => (
          <div key={v} className="grid-line" style={{ bottom: `${(v / top) * 100}%` }}><span>{v}</span></div>
        ))}
        <ol className="bars">
          {rows.map((r, i) => (
            <li key={r.day} className={i > rows.length - 4 ? 'near-end' : i < 3 ? 'near-start' : ''}>
              <button
                type="button"
                className="bar-hit"
                aria-label={`${dayLabel(r.day)}: ${r.count} ${r.count === 1 ? 'release' : 'releases'}${r.stops.map((s) => `. Show-stopper: ${s.title}`).join('')}`}
                onPointerEnter={() => setActive(r.day)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(r.day)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(r.day)}
              >
                <span className="bar" style={{ height: `${(r.count / top) * 100}%` }}>
                  <span className="bar-top">
                    {r.stops.length > 0 && <span className="stop-mark">&#10005;</span>}
                    {r.day === busiest && <span className="bar-count">{r.count}</span>}
                  </span>
                </span>
              </button>
              {active === r.day && (
                <div className="tip" aria-hidden="true">
                  <b>{r.count} {r.count === 1 ? 'release' : 'releases'}</b>
                  <span>{dayLabel(r.day)}</span>
                  {r.stops.map((s) => <span key={s.id} className="tip-stop">&#10005; {s.title}</span>)}
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
      <div className="axis" aria-hidden="true">
        {rows.map((r, i) => <span key={r.day}>{(rows.length - 1 - i) % 2 === 0 ? dayLabel(r.day).replace(/^\w+ /, i < 2 ? '$&' : '') : ''}</span>)}
      </div>
    </section>
  );
}
