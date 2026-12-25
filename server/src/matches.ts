import { Router, type Response } from 'express';
import { requireAdmin } from './auth.js';
import { AUTO_MS, autoPlay } from './auto.js';
import { ballsAfter, ballsOf, message } from './balls.js';
import { type Ball, inningsScores, matchFinished, nextDelivery, type Outcome, randomOutcome, resultOf } from './cricket.js';
import { pool } from './db/pool.js';
import { reset, scheduleRestart } from './restart.js';
import { askRouter } from './ask.js';
import { chatRouter } from './chat.js';
import { addCommentary } from './commentary.js';
import { onWatchers, publish, viewers } from './live.js';
import { predictionsRouter, scoreOver } from './predictions.js';
import { squadFor } from './squads.js';
import { resolveMatchRef } from './match-ref.js';

type Match = { id: number; slug: string | null; teamA: string; teamB: string; status: string };

const MATCH = `SELECT id, slug, team_a AS "teamA", team_b AS "teamB", status FROM matches`;
const matchId = (value: unknown) => (/^[1-9]\d{0,8}$/.test(String(value)) ? Number(value) : 0);
const notFound = (res: Response) => res.status(404).json({ error: 'Match not found' });

export const matchesRouter = Router();

matchesRouter.get('/', async (_req, res) => {
  const matches = (await pool.query<Match>(`${MATCH} WHERE NOT removed ORDER BY id`)).rows;
  res.json({
    matches: await Promise.all(matches.map(async (m) => {
      const balls = await ballsOf(pool, m.id);
      const result = resultOf(balls, m.teamA, m.teamB);
      const now = result ? null : nextDelivery(balls, [squadFor(m.teamA), squadFor(m.teamB)]);
      const players = now && { striker: now.batter, nonStriker: now.nonStriker, bowler: now.bowler };
      return { ...m, id: m.slug ?? m.id, auto: auto.isOn(m.id), score: inningsScores(balls), result, players };
    })),
  });
});

matchesRouter.get('/:id/balls', async (req, res) => {
  const ref = await resolveMatchRef(req.params.id);
  if (!ref) return notFound(res);
  const id = ref.id;
  const since = String(req.query.since ?? '0');
  if (!/^\d{1,9}$/.test(since)) return res.status(400).json({ error: 'since must be a whole number' });
  res.json({ balls: (await ballsAfter(pool, id, Number(since))).map(message) });
});

// Optional body fields let the admin choose what happens; anything left out is random.
function chosenOutcome(body: Record<string, unknown> = {}): Outcome | null {
  if (Object.keys(body).length === 0) return randomOutcome();
  const { runsBat = 0, extraType = null, wicket = false } = body;
  if (typeof runsBat !== 'number' || ![0, 1, 2, 3, 4, 6].includes(runsBat)) return null;
  if (![null, 'wide', 'noball', 'bye', 'legbye'].includes(extraType as string | null)) return null;
  if (typeof wicket !== 'boolean' || (wicket && (extraType !== null || runsBat !== 0))) return null;
  if (runsBat !== 0 && extraType !== null && extraType !== 'noball') return null;
  return { runsBat, extraType: extraType as Outcome['extraType'], extraRuns: extraType ? 1 : 0, wicket };
}

// Saves one ball, scores predictions and tells everyone watching.
export async function bowl(id: number, outcome: Outcome) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Lock the match so two simulate calls cannot create the same seq.
    const match = (await client.query<Match>(`${MATCH} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!match) {
      await client.query('ROLLBACK');
      return { status: 404 as const, error: 'Match not found' };
    }
    const balls = await ballsOf(client, id);
    if (match.status === 'finished' || matchFinished(balls)) {
      await client.query('ROLLBACK');
      return { status: 409 as const, error: 'Match is finished' };
    }
    const { nonStriker, ...next } = nextDelivery(balls, [squadFor(match.teamA), squadFor(match.teamB)]);
    const ball: Ball = {
      seq: (balls.at(-1)?.seq ?? (await client.query('SELECT seq_base FROM matches WHERE id = $1', [id])).rows[0].seq_base) + 1,
      ...next,
      ...outcome,
      playerOut: outcome.wicket ? next.batter : null,
      commentary: null,
    };
    await client.query(
      `INSERT INTO balls (match_id, seq, innings, over_no, ball_no, batter, bowler,
         runs_bat, extra_runs, extra_type, wicket, player_out)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, ball.seq, ball.innings, ball.over, ball.ball, ball.batter, ball.bowler,
        ball.runsBat, ball.extraRuns, ball.extraType, ball.wicket, ball.playerOut],
    );
    balls.push(ball);
    await scoreOver(client, id, balls, ball);
    await client.query('UPDATE matches SET status = $2 WHERE id = $1', [id, matchFinished(balls) ? 'finished' : 'live']);
    await client.query('COMMIT');
    const demo = match.slug === 'demo'; // the demo loop restarts it by itself
    if (matchFinished(balls) && !demo) restartLater(id);
    publish(id, ball); // only after the ball is saved
    // Runs in the background, never delays the feed. The demo never stops, so it only
    // spends AI quota while someone is connected, and only Groq's.
    addCommentary(id, ball, { ai: !demo || viewers(id) > 0, gemini: !demo });
    return { status: 201 as const, ball: message(ball), score: inningsScores(balls), finished: matchFinished(balls) };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// The brief asks for a ball at least every 3 seconds. This leaves time to save each one.
const DEMO_MS = 2500;
let demoId = 0;

// One turn of the demo loop: a finished game starts again at once, and an error never stops it.
export async function demoStep(id: number) {
  try {
    await reset(id); // does nothing unless the last game has finished
    await bowl(id, randomOutcome());
  } catch (error) {
    console.error(`Demo ball failed, trying again: ${(error as Error).message}`);
  }
  return true;
}

const auto = autoPlay(
  async (id) => {
    if (id === demoId) return demoStep(id);
    const result = await bowl(id, randomOutcome());
    return result.status === 201 && !result.finished;
  },
  (id) => (id === demoId ? Math.min(AUTO_MS(), DEMO_MS) : AUTO_MS()),
);
export const stopAutoPlay = auto.stopAll;

export async function startDemoMatch() {
  try {
    const demo = await resolveMatchRef('demo');
    if (!demo) return;
    demoId = demo.id;
    auto.adminStart(demo.id);
  } catch (error) {
    console.error(`Demo match not started, trying again: ${(error as Error).message}`);
    setTimeout(startDemoMatch, 5000).unref();
  }
}

// A finished match starts again after a minute.
function restartLater(id: number) {
  scheduleRestart(id, auto.resume);
}

// Matches that finished before the server restarted.
export async function restartFinished() {
  const { rows } = await pool.query<{ id: number }>(
    "SELECT id FROM matches WHERE status = 'finished' AND NOT removed AND slug IS DISTINCT FROM 'demo'",
  );
  rows.forEach((m) => restartLater(m.id));
}
onWatchers(auto.watching);

matchesRouter.post('/:id/simulate', requireAdmin, async (req, res) => {
  const outcome = chosenOutcome(req.body);
  if (!outcome) return res.status(400).json({ error: 'That ball is not possible' });
  const ref = await resolveMatchRef(req.params.id);
  if (!ref) return notFound(res);
  const { status, ...result } = await bowl(ref.id, outcome);
  res.status(status).json(result);
});

// Start or stop a ball every few seconds: {"on": true} or {"on": false}
matchesRouter.post('/:id/auto', requireAdmin, async (req, res) => {
  const ref = await resolveMatchRef(req.params.id);
  if (!ref) return notFound(res);
  const id = ref.id;
  const on = req.body?.on;
  if (typeof on !== 'boolean') return res.status(400).json({ error: 'Send {"on": true} or {"on": false}' });
  const match = (await pool.query<Match>(`${MATCH} WHERE id = $1`, [id])).rows[0];
  if (!match) return notFound(res);
  if (match.slug === 'demo') {
    if (!on) return res.status(409).json({ error: 'The demo match is always live' });
    return res.json({ auto: true });
  }
  if (on && match.status === 'finished') return res.status(409).json({ error: 'Match is finished' });
  if (on) auto.adminStart(id);
  else auto.adminStop(id);
  res.json({ auto: auto.isOn(id) });
});

matchesRouter.use(
  '/:id',
  async (req, res, next) => {
    const ref = await resolveMatchRef((req.params as { id: string }).id);
    if (!ref) return notFound(res);
    res.locals.matchId = ref.id;
    next();
  },
  predictionsRouter,
  chatRouter,
  askRouter,
);
