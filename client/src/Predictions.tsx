import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Session } from './api';
import { button, card, ErrorBox } from './ui';
import { BUCKETS, type Bucket, type OverId } from '../../server/src/cricket';

type Mine = OverId & { bucket: Bucket; points: number | null };
type Row = { rank: number; userId: number; name: string; points: number };
type Data = { open: OverId | null; predictions: Mine[]; leaderboard: Row[] };

const label = (o: OverId) => `over ${o.over}${o.innings === 2 ? ' (2nd innings)' : ''}`;

// `changed` is different whenever an over starts or ends, which is when this data changes.
export function Predictions({ session, id, changed, onExpired }: {
  session: Session; id: number; changed: string; onExpired: () => void;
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
  const past = data.predictions.filter((p) => p !== chosen).slice(0, 5);

  return (
    <>
      {fan && (
        <section className={card}>
          <h3 className="mb-2 text-lg font-bold">🎯 Predict the runs</h3>
          {error && <ErrorBox message={error} />}
          {!data.open ? (
            <p className="text-slate-600">No more overs to predict.</p>
          ) : chosen ? (
            <p role="status">Your prediction for {label(data.open)}: <strong>{chosen.bucket}</strong> runs.</p>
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
          {past.length > 0 && (
            <ul className="mt-3 text-sm text-slate-600">
              {past.map((p) => (
                <li key={`${p.innings}-${p.over}`}>
                  {label(p)}: {p.bucket} → {p.points === null ? 'waiting' : `${p.points} points`}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section className={card}>
        <h3 className="mb-2 text-lg font-bold">🏆 Leaderboard</h3>
        {!data.leaderboard.length ? (
          <p className="text-slate-600">No predictions yet.</p>
        ) : (
          <table className="w-full text-left">
            <thead className="text-sm text-slate-500">
              <tr><th scope="col">Rank</th><th scope="col">Name</th><th scope="col" className="text-right">Points</th></tr>
            </thead>
            <tbody>
              {data.leaderboard.map((r) => (
                <tr key={r.userId} className={`border-t border-slate-100 ${r.userId === session.user.id ? 'bg-amber-100 font-bold' : ''}`}>
                  <td className="py-2">{['🥇', '🥈', '🥉'][r.rank - 1] ?? r.rank}</td><td>{r.name}</td><td className="text-right">{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
