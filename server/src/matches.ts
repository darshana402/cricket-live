import { Router, type Response } from 'express';
import { requireAdmin } from './auth.js';
import { autoPlay } from './auto.js';
import { ballsOf, message } from './balls.js';
import { type Ball, inningsScores, matchFinished, nextDelivery, type Outcome, randomOutcome, resultOf } from './cricket.js';
import { pool } from './db/pool.js';
import { scheduleRestart } from './restart.js';
import { askRouter } from './ask.js';
import { chatRouter } from './chat.js';
import { addCommentary } from './commentary.js';
import { onWatchers, publish } from './live.js';
import { predictionsRouter, scoreOver } from './predictions.js';
import { squadFor } from './squads.js';

type Match = { id: number; teamA: string; teamB: string; status: string };

const MATCH = `SELECT id, team_a AS "teamA", team_b AS "teamB", status FROM matches`;
const matchId = (value: unknown) => (/^[1-9]\d{0,8}$/.test(String(value)) ? Number(value) : 0);
const notFound = (res: Response) => res.status(404).json({ error: 'Match not found' });

export const matchesRouter = Router();

matchesRouter.get('/', async (_req, res) => {
  const matches = (await pool.query<Match>(`${MATCH} ORDER BY id`)).rows;
  res.json({
    matches: await Promise.all(matches.map(async (m) => {
      const balls = await ballsOf(pool, m.id);
      return { ...m, auto: auto.isOn(m.id), score: inningsScores(balls), result: resultOf(balls, m.teamA, m.teamB) };
    })),
  });
});

matchesRouter.get('/:id/balls', async (req, res) => {
  const id = matchId(req.params.id);
  const since = String(req.query.since ?? '0');
  if (!/^\d{1,9}$/.test(since)) return res.status(400).json({ error: 'since must be a whole number' });
  if (!(await pool.query('SELECT 1 FROM matches WHERE id = $1', [id])).rowCount) return notFound(res);
  res.json({ balls: (await ballsOf(pool, id, Number(since))).map(message) });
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
    const next = nextDelivery(balls, [squadFor(match.teamA), squadFor(match.teamB)]);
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
    if (matchFinished(balls)) restartLater(id);
    publish(id, ball); // only after the ball is saved
    addCommentary(id, ball); // runs in the background, never delays the feed
    return { status: 201 as const, ball: message(ball), score: inningsScores(balls), finished: matchFinished(balls) };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const auto = autoPlay(async (id) => {
  const result = await bowl(id, randomOutcome());
  return result.status === 201 && !result.finished;
});
export const stopAutoPlay = auto.stopAll;

// A finished match starts again after a minute.
function restartLater(id: number) {
  scheduleRestart(id, auto.resume);
}

// Matches that finished before the server restarted.
export async function restartFinished() {
  const { rows } = await pool.query<{ id: number }>("SELECT id FROM matches WHERE status = 'finished'");
  rows.forEach((m) => restartLater(m.id));
}
onWatchers(auto.watching);

matchesRouter.post('/:id/simulate', requireAdmin, async (req, res) => {
  const outcome = chosenOutcome(req.body);
  if (!outcome) return res.status(400).json({ error: 'That ball is not possible' });
  const { status, ...result } = await bowl(matchId(req.params.id), outcome);
  res.status(status).json(result);
});

// Start or stop a ball every few seconds: {"on": true} or {"on": false}
matchesRouter.post('/:id/auto', requireAdmin, async (req, res) => {
  const id = matchId(req.params.id);
  const on = req.body?.on;
  if (typeof on !== 'boolean') return res.status(400).json({ error: 'Send {"on": true} or {"on": false}' });
  const match = (await pool.query<Match>(`${MATCH} WHERE id = $1`, [id])).rows[0];
  if (!match) return notFound(res);
  if (on && match.status === 'finished') return res.status(409).json({ error: 'Match is finished' });
  if (on) auto.adminStart(id);
  else auto.adminStop(id);
  res.json({ auto: auto.isOn(id) });
});

matchesRouter.use(
  '/:id',
  (req, res, next) => {
    res.locals.matchId = matchId((req.params as { id: string }).id);
    next();
  },
  predictionsRouter,
  chatRouter,
  askRouter,
);
