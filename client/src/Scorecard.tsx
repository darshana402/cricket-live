import { TabCard, type Tab } from './TabCard';
import type { Ball, Players } from './api';
import { isLegal, score } from '../../server/src/cricket';
import { squadFor } from '../../server/src/squads';

const HEAD = 'bg-slate-50 text-xs uppercase tracking-wider text-slate-500';
const CELL = 'px-2 py-1.5';
const NUMBER = `${CELL} text-right tabular-nums`;

function Innings({ team, balls, players }: { team: string; balls: Ball[]; players: Players | null }) {
  // The two at the crease are listed even before they have faced a ball.
  const batters = [...new Set([...balls.map((b) => b.batter), ...(players ? [players.striker, players.nonStriker] : [])])];
  const bowlers = [...new Set(balls.map((b) => b.bowler))];
  const waiting = squadFor(team).filter((name) => !batters.includes(name));
  if (!batters.length) return <p className="text-sm leading-7 text-slate-600"><strong>Yet to bat:</strong> {waiting.join(', ')}</p>;
  const total = score(balls);

  return (
    <>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Batting</caption>
        <thead className={HEAD}>
          <tr>
            <th scope="col" className={CELL}>Batter</th>
            {['R', 'B', '4s', '6s'].map((h) => <th key={h} scope="col" className={NUMBER}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {batters.map((name) => {
            const own = balls.filter((b) => b.batter === name);
            const out = balls.some((b) => b.playerOut === name);
            return (
              <tr key={name} className="border-t border-slate-100">
                <th scope="row" className={`${CELL} font-medium`}>
                  {name}
                  {name === players?.striker && <span className="text-emerald-700"> *</span>}
                  {out && <span className="ml-1 text-xs font-normal text-red-700">out</span>}
                </th>
                <td className={`${NUMBER} font-bold`}>{own.reduce((sum, b) => sum + b.runsBat, 0)}</td>
                <td className={NUMBER}>{own.filter((b) => b.extraType !== 'wide').length}</td>
                <td className={NUMBER}>{own.filter((b) => b.runsBat === 4).length}</td>
                <td className={NUMBER}>{own.filter((b) => b.runsBat === 6).length}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t-2 border-slate-200">
          <tr>
            <th scope="row" className={`${CELL} font-medium text-slate-600`}>Extras</th>
            <td className={NUMBER}>{balls.reduce((sum, b) => sum + b.extraRuns, 0)}</td>
            <td colSpan={3} />
          </tr>
          <tr className="bg-emerald-50">
            <th scope="row" className={`${CELL} font-black`}>Total</th>
            <td className={`${NUMBER} font-black`}>{total.runs}</td>
            <td colSpan={3} className={`${NUMBER} text-slate-600`}>{total.wickets} wkts · {total.overs} ov</td>
          </tr>
        </tfoot>
      </table>
      {waiting.length > 0 && (
        <p className="mt-2 px-2 text-xs leading-5 text-slate-500"><strong>Yet to bat:</strong> {waiting.join(', ')}</p>
      )}
      {bowlers.length > 0 && (
        <table className="mt-3 w-full text-left text-sm">
          <caption className="sr-only">Bowling</caption>
          <thead className={HEAD}>
            <tr>
              <th scope="col" className={CELL}>Bowler</th>
              {['O', 'R', 'W'].map((h) => <th key={h} scope="col" className={NUMBER}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {bowlers.map((name) => {
              const own = balls.filter((b) => b.bowler === name);
              const legal = own.filter(isLegal).length;
              const runs = own.reduce((sum, b) => sum + b.runsBat + (isLegal(b) ? 0 : b.extraRuns), 0);
              return (
                <tr key={name} className="border-t border-slate-100">
                  <th scope="row" className={`${CELL} font-medium`}>{name}</th>
                  <td className={NUMBER}>{Math.floor(legal / 6)}.{legal % 6}</td>
                  <td className={NUMBER}>{runs}</td>
                  <td className={`${NUMBER} font-bold`}>{own.filter((b) => b.wicket).length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

// One heading per innings; the one being played opens by itself.
export function Scorecard({ balls, teams, players }: { balls: Ball[]; teams: [string, string]; players: (Players & { innings: number }) | null }) {
  const current = players?.innings ?? balls.at(-1)?.innings ?? 1;
  const tabs: Tab[] = teams.map((team, i) => ({
    key: String(i + 1),
    icon: '🏏',
    label: team,
    content: () => <Innings team={team} balls={balls.filter((b) => b.innings === i + 1)} players={players?.innings === i + 1 ? players : null} />,
  }));
  return <TabCard name="Scorecard" tabs={tabs} start={String(current)} className="max-h-[36rem] md:h-full md:max-h-none" />;
}
