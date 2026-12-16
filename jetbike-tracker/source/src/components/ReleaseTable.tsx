import { cleanSubject, formatWhen } from '@/lib/cards';
import type { Release } from '@/types';

const REPO = 'https://github.com/n8cox/jetbike-play/commit/';

export function ReleaseTable({ releases }: { releases: Release[] }) {
  const gated = releases.filter((r) => r.gate).length;
  return (
    <details className="releases">
      <summary>Every release, {releases.length} of them</summary>
      <p>Straight from the public repo. {gated} of them waited for the full automated test run. The rest went out without it.</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th scope="col">When (Eastern)</th><th scope="col">Version</th><th scope="col">What the commit says</th><th scope="col">Full tests</th></tr></thead>
          <tbody>
            {[...releases].reverse().map((r) => (
              <tr key={r.sha}>
                <td>{formatWhen(r.at)}</td>
                <td><a href={REPO + r.sha}>{r.version ?? r.sha}</a></td>
                <td>{cleanSubject(r.subject)}</td>
                <td>{r.gate === null ? '' : r.gate ? 'passed' : 'skipped'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
