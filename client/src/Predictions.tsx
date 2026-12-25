import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Session } from './api';
import { TabCard, type Tab } from './TabCard';
import { button, ErrorBox } from './ui';
import { BUCKETS, type Bucket, type OverId } from '../../server/src/cricket';

type Mine = OverId & { bucket: Bucket; points: number | null };
type Row = { rank: number; userId: number; name: string; points: number };
type Data = { open: OverId | null; predictions: Mine[]; leaderboard: Row[] };

const HEAD = 'bg-slate-50 text-xs uppercase tracking-wider text-slate-500';
const CELL = 'px-2 py-2';

const label = (o: OverId) => `over ${o.over}${o.innings === 2 ? ' (2nd innings)' : ''}`;

// `changed` is different whenever an over starts or ends, which is when this data changes.
export function Predictions({ session, id, changed, onExpired }: {
  session: Session; id: number | 'demo'; changed: string; onExpired: () => void;
}) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fan = session.user.role === 'fan';

  const reload = useCallback(async () => {
    try {
      const [mine, board] = await Promise.all([
        api<Pick<Data, 'open' | 'predictions'>>(`/matches/${id}/predictions`, session.token),
        api<Pick<Data, 'leaderboard'>>(`/matches/${id}/leaderboard`, session.token),
      ]);
      setData({ ...mine, ...board });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError((e as Error).message);
    }
  }, [id, session.token, onExpired]);

  useEffect(() => void reload(), [reload, changed]);
  useEffect(() => setError(''), [changed]);

  async function predict(bucket: Bucket) {
    setBusy(true);
    setError('');
    try {
      await api(`/matches/${id}/predictions`, session.token, { ...data!.open, bucket });
    } catch (e) {
      setError((e as Error).message);
    }
    await reload();
    setBusy(false);
  }

  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : <p role="status">Loading predictions…</p>;

  const chosen = data.predictions.find((p) => p.innings === data.open?.innings && p.over === data.open?.over);
  const past = data.predictions.filter((p) => p !== chosen).slice(0, 8);

  const predictPanel = (
    <>
      {error && <ErrorBox message={error} />}
      {!data.open ? (
        <p className="text-slate-600">No more overs to predict.</p>
      ) : chosen ? (
        <p role="status" className="rounded-xl bg-emerald-50 p-3">
          Your prediction for {label(data.open)}: <strong>{chosen.bucket}</strong> runs.
        </p>
      ) : (
        <>
          <p className="mb-2">How many runs in {label(data.open)}?</p>
          <div className="flex gap-2">
            {BUCKETS.map((b) => (
              <button key={b} className={`${button} flex-1`} disabled={busy} onClick={() => predict(b)}>
                {b}
              </button>
            ))}
          </div>
        </>
      )}
      <table className="mt-4 w-full text-left text-sm">
        <caption className="mb-2 text-left font-bold text-slate-900">Your predictions</caption>
        <thead className={HEAD}>
          <tr>
            <th scope="col" className={CELL}>Over</th>
            <th scope="col" className={CELL}>Innings</th>
            <th scope="col" className={CELL}>Your pick</th>
            <th scope="col" className={`${CELL} text-right`}>Points</th>
          </tr>
        </thead>
        <tbody>
          {(chosen ? [chosen, ...past] : past).map((p) => (
            <tr key={`${p.innings}-${p.over}`} className="border-t border-slate-100">
              <td className={CELL}>{p.over}</td>
              <td className={CELL}>{p.innings === 1 ? '1st' : '2nd'}</td>
              <td className={`${CELL} font-bold`}>{p.bucket}</td>
              <td className={`${CELL} text-right`}>
                {p.points === null ? <span className="text-slate-500">Waiting</span> : <strong>{p.points}</strong>}
              </td>
            </tr>
          ))}
          {!chosen && !past.length && (
            <tr className="border-t border-slate-100">
              <td colSpan={4} className={`${CELL} text-slate-600`}>You have not predicted an over yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );

  const board = !data.leaderboard.length ? (
    <p className="text-slate-600">No predictions yet.</p>
  ) : (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">Leaderboard</caption>
      <thead className={HEAD}>
        <tr>
          <th scope="col" className={CELL}>Rank</th>
          <th scope="col" className={CELL}>Name</th>
          <th scope="col" className={`${CELL} text-right`}>Points</th>
        </tr>
      </thead>
      <tbody>
        {data.leaderboard.map((r) => (
          <tr key={r.userId} className={`border-t border-slate-100 ${r.userId === session.user.id ? 'bg-amber-100 font-bold' : ''}`}>
            <td className={CELL}>{['🥇', '🥈', '🥉'][r.rank - 1] ?? r.rank}</td>
            <td className={`${CELL} break-all`}>{r.name}</td>
            <td className={`${CELL} text-right`}>{r.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const tabs: Tab[] = [{ key: 'board', icon: '🏆', label: 'Leaderboard', content: () => board }];
  if (fan) tabs.unshift({ key: 'predict', icon: '🎯', label: 'Predict', content: () => predictPanel });
  return <TabCard name="Predictions and leaderboard" tabs={tabs} className="max-h-[23rem] shrink-0" />;
}
