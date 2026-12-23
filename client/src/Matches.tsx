import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Ball, type Match, type Session } from './api';
import { button, card, ErrorBox, link } from './ui';
import { useLiveBalls } from './useLiveBalls';
// The same scoring rules as the server, so the two can never disagree.
import { inningsScores, matchFinished, openOver, overResult } from '../../server/src/cricket';
import { Predictions } from './Predictions';
import { Chat } from './Chat';
import { Ask } from './Ask';

type Props = { session: Session; onExpired: () => void };

// Loads data and keeps track of errors. A 401 means the login has expired.
function useLoad<T>(load: () => Promise<T>, onExpired: () => void) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError((e as Error).message);
    }
  }, [load, onExpired]);
  useEffect(() => void reload(), [reload]);
  return { data, error, reload };
}

function ScoreLines({ match }: { match: Match }) {
  return (
    <ul className="mt-2 space-y-1">
      {[match.teamA, match.teamB].map((team, i) => {
        const s = match.score.find((x) => x.innings === i + 1);
        return (
          <li key={team} className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span>{team}</span>
            {s ? (
              <span className="text-right">
                <strong className="text-xl">{s.runs}/{s.wickets}</strong>{' '}
                <span className="text-sm text-slate-600">({s.overs} overs, run rate {s.runRate})</span>
              </span>
            ) : (
              <span className="text-sm text-slate-500">Yet to bat</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function MatchList({ session, onExpired, onOpen }: Props & { onOpen: (id: number) => void }) {
  const load = useCallback(() => api<{ matches: Match[] }>('/matches', session.token), [session.token]);
  const { data, error, reload } = useLoad(load, onExpired);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <p role="status">Loading matches…</p>;
  if (!data.matches.length) return <p>No matches yet.</p>;

  return (
    <ul className="space-y-3">
      {data.matches.map((m) => (
        <li key={m.id} className={card}>
          <p className="text-xs font-semibold uppercase text-slate-500">{m.status}</p>
          <ScoreLines match={m} />
          <button className={`${link} mt-3`} onClick={() => onOpen(m.id)}>
            Open {m.teamA} vs {m.teamB}
          </button>
        </li>
      ))}
    </ul>
  );
}

const mark = (b: Ball) => {
  if (b.wicket) return 'W';
  if (b.extraType === 'wide') return 'Wd';
  if (b.extraType === 'noball') return b.runsBat ? `Nb+${b.runsBat}` : 'Nb';
  if (b.extraType) return `${b.extraRuns}${b.extraType === 'bye' ? 'b' : 'lb'}`;
  return String(b.runsBat);
};

const describe = (b: Ball) => {
  if (b.wicket) return 'Wicket';
  if (b.extraType === 'wide') return 'Wide, 1 run';
  if (b.extraType === 'noball') return `No ball, ${1 + b.runsBat} runs`;
  if (b.extraType) return `${b.extraRuns} ${b.extraType === 'bye' ? 'bye' : 'leg bye'}`;
  return `${b.runsBat} ${b.runsBat === 1 ? 'run' : 'runs'}`;
};

export function MatchPage({ session, onExpired, id, onBack }: Props & { id: number; onBack: () => void }) {
  const load = useCallback(async () => {
    const list = await api<{ matches: Match[] }>('/matches', session.token);
    return { match: list.matches.find((m) => m.id === id) };
  }, [id, session.token]);
  const { data, error, reload } = useLoad(load, onExpired);
  const { balls, chat, connected } = useLiveBalls(id);
  const [busy, setBusy] = useState(false);
  const [simulateError, setSimulateError] = useState('');

  async function simulate() {
    setBusy(true);
    setSimulateError('');
    try {
      await api(`/matches/${id}/simulate`, session.token, {});
    } catch (e) {
      setSimulateError((e as Error).message);
    }
    setBusy(false);
  }

  const back = <button className={link} onClick={onBack}>← All matches</button>;
  if (error && !data) return <>{back}<ErrorBox message={error} onRetry={reload} /></>;
  if (!data) return <p role="status">Loading match…</p>;
  if (!data.match) return <>{back}<p>Match not found.</p></>;

  const latest = [...balls].reverse();
  const match = { ...data.match, score: inningsScores(balls) };
  const last = balls.at(-1);
  const changed = JSON.stringify([openOver(balls), last && overResult(balls, last)]);

  return (
    <div className="space-y-3">
      {back}
      <section className={card} aria-live="polite">
        <h2 className="text-lg font-semibold">{data.match.teamA} vs {data.match.teamB}</h2>
        <ScoreLines match={match} />
      </section>
      <p role="status" className={`text-sm font-medium ${connected ? 'text-emerald-700' : 'text-amber-700'}`}>
        {connected ? '● Live' : 'Connecting…'}
      </p>
      {simulateError && <ErrorBox message={simulateError} />}
      <div>
        {session.user.role === 'admin' && (
          <button className={button} onClick={simulate} disabled={busy || matchFinished(balls)}>
            Simulate next ball
          </button>
        )}
      </div>
      <Predictions session={session} id={id} changed={changed} onExpired={onExpired} />
      <Ask session={session} id={id} onExpired={onExpired} />
      <Chat session={session} id={id} live={chat} connected={connected} onExpired={onExpired} />
      <section className={card}>
        <h3 className="mb-2 font-semibold">Ball by ball</h3>
        {!latest.length && (
          <p className="text-slate-600">{connected ? 'No balls bowled yet.' : 'Loading balls…'}</p>
        )}
        <ol className="divide-y divide-slate-100">
          {latest.map((b) => (
            <li key={b.seq} className="flex items-center gap-3 py-2">
              <span aria-hidden="true" className="w-8 shrink-0 text-sm text-slate-500">{b.over - 1}.{b.ball}</span>
              <span
                aria-hidden="true"
                className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold ${
                  b.wicket ? 'bg-red-600 text-white' : b.runsBat >= 4 ? 'bg-emerald-600 text-white' : 'bg-slate-200'
                }`}
              >
                {mark(b)}
              </span>
              <span className="min-w-0 text-sm break-words">
                <span className="sr-only">Over {b.over}, ball {b.ball}. </span>
                {b.bowler} to {b.batter}: <strong>{describe(b)}</strong>
                {b.innings === 2 && <span className="text-slate-500"> (2nd innings)</span>}
                {b.commentary && <span className="block text-slate-600">{b.commentary}</span>}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
