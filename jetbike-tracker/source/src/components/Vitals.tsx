import { LOG_CHECKED_THROUGH } from '@/data/log';
import { dayLabel, dayOf, days, duration, statusTally, uptime } from '@/lib/cards';
import type { PulseCard, Release } from '@/types';

export function Vitals({ releases, cards, now }: { releases: Release[]; cards: PulseCard[]; now: Date }) {
  const first = releases[0].at;
  const span = days(dayOf(first), dayOf(now)).length;
  const active = new Set(releases.map((r) => dayOf(r.at))).size;
  const up = uptime(cards, first, LOG_CHECKED_THROUGH);
  const stops = statusTally(cards)[0].count;
  const everyone = cards.filter((c) => c.status === 'red' && c.downFrom).length;
  const slowest = cards
    .filter((c) => c.status === 'red' && c.reportedAt)
    .sort((a, b) => (Date.parse(b.updatedAt) - Date.parse(b.reportedAt!)) - (Date.parse(a.updatedAt) - Date.parse(a.reportedAt!)))[0];
  return (
    <dl className="vitals">
      <div><dt>Public releases</dt><dd>{releases.length}</dd><p>since {dayLabel(dayOf(first))}, on {active} of {span} days</p></div>
      <div><dt>Estimated uptime</dt><dd>{up.pct}%</dd><p>{up.downMin} minutes down at most, through {dayLabel(dayOf(LOG_CHECKED_THROUGH))}</p></div>
      <div><dt>Show-stoppers</dt><dd>{stops}</dd><p>{everyone} hit everyone, {stops - everyone} hit a single device</p></div>
      <div><dt>Slowest show-stopper fix</dt><dd>{duration(slowest.reportedAt!, slowest.updatedAt)}</dd><p>from the report to a fix going live</p></div>
    </dl>
  );
}
