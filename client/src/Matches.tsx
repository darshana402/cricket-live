import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Ball, type Match, type Players, type Session } from './api';
import { button, card, ErrorBox, link } from './ui';
import { useLiveBalls } from './useLiveBalls';
// The same scoring rules as the server, so the two can never disagree.
import { inningsScores, matchFinished, nextDelivery, openOver, resultOf, overResult } from '../../server/src/cricket';
import { squadFor } from '../../server/src/squads';
import { Predictions } from './Predictions';
import { MatchTalk } from './MatchTalk';
import { Scorecard } from './Scorecard';
import { TeamBadge } from './Flag';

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

function ScoreLines({ match, stacked }: { match: Match; stacked?: boolean }) {
  return (
    <ul className={`mt-3 grid gap-3 ${stacked ? '' : 'sm:grid-cols-2'}`}>
      {[match.teamA, match.teamB].map((team, i) => {
        const s = match.score.find((x) => x.innings === i + 1);
        return (
          <li key={team} className="flex items-center gap-3 rounded-xl bg-white/10 p-4">
            <TeamBadge team={team} second={i > 0} />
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

function AtTheCrease({ players, stacked }: { players: Players; stacked?: boolean }) {
  return (
    <dl className={`mt-3 grid gap-2 ${stacked ? '' : 'sm:grid-cols-3'}`}>
      {[
        ['🏏 Striker', players.striker],
        ['Non-striker', players.nonStriker],
        ['🎯 Bowler', players.bowler],
      ].map(([role, name]) => (
        <div key={role} className={`rounded-xl bg-white/10 px-3 py-2 ${stacked ? 'flex items-center justify-between gap-2' : ''}`}>
          <dt className="text-xs font-bold uppercase tracking-wide text-emerald-100">{role}</dt>
          <dd className="font-semibold break-words">{name}</dd>
        </div>
      ))}
    </dl>
  );
}

export function MatchList({ session, onExpired, onOpen }: Props & { onOpen: (id: number | 'demo') => void }) {
  const load = useCallback(() => api<{ matches: Match[] }>('/matches', session.token), [session.token]);
  const { data, error, reload } = useLoad(load, onExpired);
  // Keeps the scores on this page moving.
  useEffect(() => {
    const timer = window.setInterval(reload, 3000);
    return () => window.clearInterval(timer);
  }, [reload]);

  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : (
    <div role="status" aria-label="Loading matches" className="h-96 animate-pulse rounded-[28px] bg-slate-200/70" />
  );
  if (!data.matches.length) return <p>No matches yet.</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-700">Match centre</p>
          <h2 className="mt-1 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Live now</h2>
        </div>
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      <ul className="space-y-5">
        {data.matches.map((m) => (
          <li key={m.id} className="bg-stadium soft-grid rounded-[28px] p-5 text-white shadow-xl shadow-emerald-950/10 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xl font-black sm:text-3xl">{m.teamA} <span className="mx-1 text-amber-300">vs</span> {m.teamB}</h3>
              <p className="flex items-center gap-2 rounded-full border border-red-400/30 bg-red-500/15 px-3 py-1.5 text-xs font-black uppercase tracking-wider">
                <span aria-hidden="true" className="live-pulse size-2 rounded-full bg-red-400" />
                {m.id === 'demo' ? 'Always live' : m.status}
              </p>
            </div>
            <div className="mt-3 grid gap-x-6 lg:grid-cols-[1.6fr_1fr]">
              <ScoreLines match={m} />
              {m.players && <AtTheCrease players={m.players} stacked />}
            </div>
            {m.result && <p className="mt-4 font-bold text-amber-300">🏆 {m.result}</p>}
            <button
              className="mt-5 w-full rounded-xl bg-amber-300 px-6 py-3 font-black text-emerald-950 shadow-lg transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto"
              onClick={() => onOpen(m.id)}
            >
              Watch live <span aria-hidden="true" className="ml-1">→</span>
            </button>
          </li>
        ))}
      </ul>
      <ul className="grid gap-4 md:grid-cols-3">
        {[
          ['🎯', 'Predict the next over', 'Pick 0-5, 6-10 or 11+ runs. The right pick earns 10 points.'],
          ['✨', 'Ask the match', 'Get answers calculated only from recorded match data.'],
          ['💬', 'Join the fan chat', 'Share every four, six and wicket with other fans.'],
        ].map(([icon, title, text]) => (
          <li key={title} className={`${card} flex items-start gap-3`}>
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-lg">{icon}</span>
            <div>
              <h3 className="font-black text-slate-900">{title}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-500">{text}</p>
            </div>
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

// The names are shown under each line, so they are not repeated at its start.
const line = (b: Ball) => {
  const text = b.commentary?.replace(`${b.bowler} to ${b.batter}: `, '') || describe(b);
  return text.charAt(0).toUpperCase() + text.slice(1);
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

export function MatchPage({ session, onExpired, id, onBack }: Props & { id: number | 'demo'; onBack: () => void }) {
  const load = useCallback(async () => {
    const list = await api<{ matches: Match[] }>('/matches', session.token);
    return { match: list.matches.find((m) => m.id === id) };
  }, [id, session.token]);
  const { data, error, reload } = useLoad(load, onExpired);
  const { balls, chat, auto: liveAuto, connected, round } = useLiveBalls(id, session.user.role === 'fan');
  const [simulateError, setSimulateError] = useState('');

  async function toggleAuto(on: boolean) {
    setSimulateError('');
    try {
      await api(`/matches/${id}/auto`, session.token, { on });
    } catch (e) {
      setSimulateError((e as Error).message);
    }
  }

  const back = <button className={`${link} no-underline`} onClick={onBack}><span aria-hidden="true">←</span> Match centre</button>;
  if (error && !data) return <>{back}<ErrorBox message={error} onRetry={reload} /></>;
  if (!data) return (
    <div role="status" className="space-y-4" aria-label="Loading match">
      {back}
      <div className="h-72 animate-pulse rounded-[28px] bg-slate-200/70" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    </div>
  );
  if (!data.match) return <>{back}<p>Match not found.</p></>;

  const latest = [...balls].reverse();
  const match = { ...data.match, score: inningsScores(balls) };
  const last = balls.at(-1);
  const changed = JSON.stringify([openOver(balls), last && overResult(balls, last)]);
  const thisOver = last ? balls.filter((b) => b.innings === last.innings && b.over === last.over) : [];
  const [first, second] = match.score;
  const now = matchFinished(balls) ? null : nextDelivery(balls, [squadFor(match.teamA), squadFor(match.teamB)]);
  const needed = first && second && !matchFinished(balls) ? first.runs + 1 - second.runs : 0;

  return (
    <div className="space-y-5">
      {back}
      <section className="bg-stadium soft-grid rounded-3xl p-5 text-white shadow-xl shadow-emerald-950/10" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="mt-1 text-xl font-black sm:text-2xl">{data.match.teamA} <span className="mx-1 text-amber-300">vs</span> {data.match.teamB}</h2>
          </div>
          <p role="status" className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-black uppercase tracking-wider ${connected ? 'border-red-400/30 bg-red-500/15 text-white' : 'border-amber-300/30 bg-amber-300/10 text-amber-200'}`}>
            {connected && <span className="live-pulse size-2 rounded-full bg-red-400" />}
            {connected ? 'Live' : 'Connecting'}
          </p>
        </div>
        <ScoreLines match={match} />
        {connected && now && <AtTheCrease players={{ striker: now.batter, nonStriker: now.nonStriker, bowler: now.bowler }} />}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-bold uppercase tracking-wider text-emerald-100/70">{thisOver.length ? 'This over' : 'Waiting for ball'}</span>
            {thisOver.map((b) => <Chip key={b.seq} ball={b} />)}
          </div>
          {needed > 0 && <p className="font-bold text-amber-300">{data.match.teamB} need {needed} to win</p>}
          {session.user.role === 'admin' && data.match.id !== 'demo' && (
            <div className="flex flex-wrap gap-2">
            <button
                className="rounded-lg bg-amber-300 px-4 py-2 font-bold text-amber-950 hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50"
                onClick={() => toggleAuto(!((liveAuto ?? data.match!.auto) && !matchFinished(balls)))}
                disabled={matchFinished(balls)}
              >
                {(liveAuto ?? data.match!.auto) && !matchFinished(balls) ? 'Stop auto play' : 'Start auto play'}
              </button>
            </div>
          )}
        </div>
      </section>
      {simulateError && <ErrorBox message={simulateError} />}
      {matchFinished(balls) && (
        <div role="status" className="rounded-2xl bg-amber-100 p-4 text-center text-amber-950">
          <p className="text-xl font-black">🏆 {resultOf(balls, data.match.teamA, data.match.teamB)}</p>
          <p>{data.match.id === 'demo' ? 'The next game starts in a few seconds.' : 'A new match starts in about a minute.'}</p>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:h-[46rem] xl:grid-cols-3">
        <section className={`${card} flex min-h-0 min-w-0 flex-col md:col-span-2 xl:col-span-1`}>
          <div className="mb-3 flex shrink-0 items-center justify-between rounded-xl bg-slate-100 px-4 py-3">
            <h3 className="font-black text-slate-950"><span aria-hidden="true">🎙️</span> Commentary</h3>
            {latest.length > 0 && <span className="text-xs font-bold text-slate-500">{latest.length} balls</span>}
          </div>
          {!latest.length && (
            <p className="text-slate-600">{connected ? 'No balls bowled yet.' : 'Loading balls…'}</p>
          )}
          <ol tabIndex={0} aria-label="Commentary" className="relative max-h-[26rem] min-h-0 flex-1 xl:max-h-none divide-y divide-slate-100 overflow-y-auto">
            {latest.map((b) => (
              <li key={b.seq} className="flex items-center gap-3 py-2">
                <span aria-hidden="true" className="w-8 shrink-0 text-sm text-slate-500">{b.over - 1}.{b.ball}</span>
                <Chip ball={b} />
                <span className="min-w-0 text-sm break-words">
                  <span className="sr-only">Over {b.over}, ball {b.ball}. </span>
                  <span className="block font-medium">{line(b)}</span>
                  <span className="block text-xs text-slate-500">
                    {b.bowler} to {b.batter} · {describe(b)}
                    {b.innings === 2 && ' · 2nd innings'}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
        <div className="flex min-h-0 min-w-0 flex-col gap-4 md:h-[46rem] xl:h-auto">
          <Predictions session={session} id={id} changed={changed} onExpired={onExpired} />
          <div className="min-h-0 md:flex-1">
            <MatchTalk session={session} id={id} live={chat} connected={connected} round={round} onExpired={onExpired} />
          </div>
        </div>
        <div className="min-h-0 min-w-0 md:h-[46rem] xl:h-auto">
          <Scorecard
            balls={balls}
            teams={[match.teamA, match.teamB]}
            players={now && { innings: now.innings, striker: now.batter, nonStriker: now.nonStriker, bowler: now.bowler }}
          />
        </div>
      </div>
    </div>
  );
}
