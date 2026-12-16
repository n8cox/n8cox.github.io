import { Board } from '@/components/Board';
import { IdentityStrip } from '@/components/IdentityStrip';
import { Pulse } from '@/components/Pulse';
import { ReleaseTable } from '@/components/ReleaseTable';
import { Vitals } from '@/components/Vitals';
import { LOG } from '@/data/log';
import { useNow } from '@/hooks/useNow';
import { useProduction } from '@/hooks/useProduction';

export function App() {
  const { releases, live } = useProduction();
  const now = useNow();
  return (
    <>
      <IdentityStrip live={live} now={now} />
      <main className="main">
        <div className="title">
          <h1>JetBike Jousting, built in public</h1>
          <p>Every release of the game, what it added, and what it broke.</p>
        </div>
        <Vitals releases={releases} cards={LOG} now={now} />
        <Pulse releases={releases} cards={LOG} now={now} />
        <Board cards={LOG} now={now} />
        <ReleaseTable releases={releases} />
      </main>
    </>
  );
}
