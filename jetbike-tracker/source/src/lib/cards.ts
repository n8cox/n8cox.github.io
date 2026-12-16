import type { PulseCard, PulseStatus, Release } from '@/types';

const TZ = 'America/New_York';
const MIN = 60_000;

/** Most recent first, by the instant. From Pulse Board. */
export function sortCards(cards: PulseCard[]): PulseCard[] {
  return [...cards].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** How many cards sit at each status, worst first. From Pulse Board. */
export function statusTally(cards: PulseCard[]): { status: PulseStatus; count: number }[] {
  const order: PulseStatus[] = ['red', 'amber', 'green'];
  return order.map((status) => ({ status, count: cards.filter((c) => c.status === status).length }));
}

/** The raw age, e.g. "47s ago". An age, not a verdict: it cannot look healthy after the source has died. From Pulse Board. */
export function formatAge(iso: string, now: Date): string {
  const s = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function duration(from: string, to: string): string {
  const m = Math.round((Date.parse(to) - Date.parse(from)) / MIN);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Calendar day in Eastern time, as YYYY-MM-DD. */
export function dayOf(when: string | Date): string {
  return new Date(when).toLocaleDateString('en-CA', { timeZone: TZ });
}

export function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
}

/** Every day from `from` to `to`, quiet days included: a gap in the chart has to be visible. */
export function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Share of the time the game was up for everyone, from the first public build to
 * `through`. Counts logged outages at their longest possible length. It stops at the
 * last hand check of the log, so an outage nobody logged yet is never counted as uptime.
 */
export function uptime(cards: PulseCard[], first: string, through: string): { pct: number; downMin: number } {
  const down = cards.reduce((sum, c) => (c.downFrom && c.downTo ? sum + Date.parse(c.downTo) - Date.parse(c.downFrom) : sum), 0);
  const span = Date.parse(through) - Date.parse(first);
  return { pct: Math.floor((1 - down / span) * 1000) / 10, downMin: Math.round(down / MIN) };
}

/** A commit subject as something a visitor can read: no branch names, no bracketed asides. */
export function cleanSubject(subject: string): string {
  const s = subject
    .replace(/^Merge (branch|remote-tracking branch) .*$/, 'Merged a work branch')
    .replace(/^Merge [\w-]+: /, '')
    .replace(/\s*\([^)]*\)?/g, '')
    .trim();
  return /^i[A-Z]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

export function mergeReleases(known: Release[], fresh: Release[]): Release[] {
  const have = new Set(known.map((r) => r.sha));
  return [...known, ...fresh.filter((r) => !have.has(r.sha))].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
