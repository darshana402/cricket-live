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
    <ul className="mt-3 grid gap-3 sm:grid-cols-2">
      {[match.teamA, match.teamB].map((team, i) => {
        const s = match.score.find((x) => x.innings === i + 1);
        return (
          <li key={team} className="flex items-center gap-3 rounded-xl bg-white/10 p-4">
            <span
              aria-hidden="true"
              className={`grid size-12 shrink-0 place-items-center rounded-full text-lg font-black ${i ? 'bg-sky-300 text-sky-950' : 'bg-amber-300 text-amber-950'}`}
            >
              {team.split(' ').map((word) => word[0]).join('').slice(0, 3)}
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">{team}</span>
              {s ? (
                <>
                  <strong className="text-4xl font-black tabular-nums">{s.runs}/{s.wickets}</strong>
                  <span className="block text-sm text-emerald-100">{s.overs} overs · run rate {s.runRate}</span>
                </>
              ) : (
                <span className="text-sm text-emerald-100">Yet to bat</span>
              )}
            </span>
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
    <div className="flex flex-1 flex-col gap-4">
      <h2 className="text-2xl font-black text-emerald-900">Matches</h2>
      <ul className="grid flex-1 gap-4 lg:grid-cols-[repeat(auto-fit,minmax(32rem,1fr))]">
        {data.matches.map((m) => (
          <li key={m.id} className="bg-stadium flex flex-col justify-center rounded-2xl p-6 text-white shadow-lg">
            <p className="w-fit rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wide">{m.status}</p>
            <ScoreLines match={m} />
            <button className={`${button} mt-4 w-fit`} onClick={() => onOpen(m.id)}>
              Open {m.teamA} vs {m.teamB} →
            </button>
          </li>
        ))}
      </ul>
      <ul className="grid gap-4 md:grid-cols-3">
        {[
          ['🎯', 'Predict the next over', 'Pick 0-5, 6-10 or 11+ runs. The right pick earns 10 points.'],
          ['✨', 'Ask the match', 'Ask a question and get an answer about this match.'],
          ['💬', 'Join the fan chat', 'Share every four, six and wicket with other fans.'],
        ].map(([icon, title, text]) => (
          <li key={title} className={card}>
            <span aria-hidden="true" className="text-3xl">{icon}</span>
            <h3 className="mt-2 font-bold">{title}</h3>
            <p className="text-sm text-slate-600">{text}</p>
          </li>
        ))}
      </ul>
    </div>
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

function Chip({ ball }: { ball: Ball }) {
  const colour = ball.wicket
    ? 'bg-red-600 text-white'
    : ball.runsBat >= 6
      ? 'bg-amber-400 text-amber-950'
      : ball.runsBat >= 4
        ? 'bg-emerald-500 text-emerald-950'
        : 'bg-slate-200 text-slate-900';
  return (
    <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold ${colour}`}>
      {mark(ball)}
    </span>
  );
}

export function MatchPage({ session, onExpired, id, onBack }: Props & { id: number; onBack: () => void }) {
  const load = useCallback(async () => {
    const list = await api<{ matches: Match[] }>('/matches', session.token);
    return { match: list.matches.find((m) => m.id === id) };
  }, [id, session.token]);
  const { data, error, reload } = useLoad(load, onExpired);
  const { balls, chat, auto: liveAuto, connected } = useLiveBalls(id, session.user.role === 'fan');
  const [busy, setBusy] = useState(false);
  const [simulateError, setSimulateError] = useState('');

  async function toggleAuto(on: boolean) {
    setSimulateError('');
    try {
      await api(`/matches/${id}/auto`, session.token, { on });
    } catch (e) {
      setSimulateError((e as Error).message);
    }
  }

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
  const thisOver = last ? balls.filter((b) => b.innings === last.innings && b.over === last.over) : [];
  const [first, second] = match.score;
  const needed = first && second && !matchFinished(balls) ? first.runs + 1 - second.runs : 0;

  return (
    <div className="space-y-4">
      {back}
      <section className="bg-stadium rounded-2xl p-6 text-white shadow-lg" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-black">{data.match.teamA} vs {data.match.teamB}</h2>
          <p role="status" className={`rounded-full px-3 py-1 text-sm font-bold ${connected ? 'bg-red-600' : 'bg-amber-700'}`}>
            {connected ? '● Live' : 'Connecting…'}
          </p>
        </div>
        <ScoreLines match={match} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-emerald-100">{thisOver.length ? 'This over' : 'Waiting for the first ball'}</span>
            {thisOver.map((b) => <Chip key={b.seq} ball={b} />)}
          </div>
          {needed > 0 && <p className="font-bold text-amber-300">{data.match.teamB} need {needed} to win</p>}
          {session.user.role === 'admin' && (
            <div className="flex flex-wrap gap-2">
            <button
                className="rounded-lg bg-amber-300 px-4 py-2 font-bold text-amber-950 hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50"
                onClick={() => toggleAuto(!((liveAuto ?? data.match!.auto) && !matchFinished(balls)))}
                disabled={matchFinished(balls)}
              >
                {(liveAuto ?? data.match!.auto) && !matchFinished(balls) ? 'Stop auto play' : 'Start auto play'}
              </button>
            <button
              className="rounded-lg bg-amber-300 px-4 py-2 font-bold text-amber-950 hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50"
              onClick={simulate}
              disabled={busy || matchFinished(balls)}
            >
              Simulate next ball
            </button>
            </div>
          )}
        </div>
      </section>
      {simulateError && <ErrorBox message={simulateError} />}
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="min-w-0 space-y-4">
          <Predictions session={session} id={id} changed={changed} onExpired={onExpired} />
          <Ask session={session} id={id} onExpired={onExpired} />
        </div>
        <div className="min-w-0 space-y-4">
          <Chat session={session} id={id} live={chat} connected={connected} onExpired={onExpired} />
        </div>
        <section className={`${card} min-w-0 md:col-span-2 xl:col-span-1`}>
          <h3 className="mb-2 text-lg font-bold">🏏 Ball by ball</h3>
          {!latest.length && (
            <p className="text-slate-600">{connected ? 'No balls bowled yet.' : 'Loading balls…'}</p>
          )}
          <ol tabIndex={0} aria-label="Ball by ball" className="max-h-[34rem] divide-y divide-slate-100 overflow-y-auto">
            {latest.map((b) => (
              <li key={b.seq} className="flex items-center gap-3 py-2">
                <span aria-hidden="true" className="w-8 shrink-0 text-sm text-slate-500">{b.over - 1}.{b.ball}</span>
                <Chip ball={b} />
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
    </div>
  );
}
