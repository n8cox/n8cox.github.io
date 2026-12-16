import { useEffect, useState } from 'react';
import snapshot from '@/data/releases.json';
import { mergeReleases } from '@/lib/cards';
import type { Release } from '@/types';

export const GAME = 'https://n8cox.github.io/jetbike-play/';
const COMMITS = 'https://api.github.com/repos/n8cox/jetbike-play/commits';
const RECHECK_MS = 60_000;

export interface LiveCheck {
  state: 'checking' | 'up' | 'down';
  at: string | null;
  version: string | null;
}

const known = snapshot as Release[];

/** Releases baked in at build time, topped up from the public repo, plus a live look at the game. */
export function useProduction() {
  const [releases, setReleases] = useState<Release[]>(known);
  const [live, setLive] = useState<LiveCheck>({ state: 'checking', at: null, version: null });

  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const since = new Date(Date.parse(known[known.length - 1].at) + 1000).toISOString();
        const fresh: Release[] = [];
        for (let page = 1; page <= 5; page++) {
          const res = await fetch(`${COMMITS}?per_page=100&page=${page}&since=${since}`);
          if (!res.ok) break;
          const rows = (await res.json()) as { sha: string; commit: { message: string; committer: { date: string } } }[];
          for (const row of rows) {
            const m = /^build \w+: (.*)/.exec(row.commit.message);
            if (m) fresh.push({ sha: row.sha.slice(0, 7), at: row.commit.committer.date, version: null, gate: null, subject: m[1] });
          }
          if (rows.length < 100) break;
        }
        if (!stop && fresh.length) setReleases(mergeReleases(known, fresh));
      } catch {
        // Offline or rate-limited: the baked-in releases still stand.
      }
    })();
    return () => { stop = true; };
  }, []);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (document.hidden) return;
      const at = () => new Date().toISOString();
      try {
        const [page, rel] = await Promise.all([
          fetch(GAME, { cache: 'no-store' }),
          fetch(`${GAME}release.json`, { cache: 'no-store' }),
        ]);
        if (!page.ok || !rel.ok) throw new Error('not served');
        const { version } = (await rel.json()) as { version?: string };
        if (!stop) setLive({ state: 'up', at: at(), version: version ?? null });
      } catch {
        if (!stop) setLive({ state: 'down', at: at(), version: null });
      }
    };
    void check();
    const timer = setInterval(() => void check(), RECHECK_MS);
    const onShow = () => void check();
    document.addEventListener('visibilitychange', onShow);
    return () => { stop = true; clearInterval(timer); document.removeEventListener('visibilitychange', onShow); };
  }, []);

  return { releases, live };
}
