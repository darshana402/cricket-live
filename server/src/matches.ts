import { Router, type Response } from 'express';
import { requireAdmin } from './auth.js';
import { ballsOf, message } from './balls.js';
import { type Ball, inningsScores, matchFinished, nextDelivery, type Outcome, randomOutcome } from './cricket.js';
import { pool } from './db/pool.js';
import { askRouter } from './ask.js';
import { chatRouter } from './chat.js';
import { addCommentary } from './commentary.js';
import { publish } from './live.js';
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
    matches: await Promise.all(matches.map(async (m) => ({ ...m, score: inningsScores(await ballsOf(pool, m.id)) }))),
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

matchesRouter.post('/:id/simulate', requireAdmin, async (req, res) => {
  const id = matchId(req.params.id);
  const outcome = chosenOutcome(req.body);
  if (!outcome) return res.status(400).json({ error: 'That ball is not possible' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Lock the match so two simulate calls cannot create the same seq.
    const match = (await client.query<Match>(`${MATCH} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!match) {
      await client.query('ROLLBACK');
      return notFound(res);
    }
    const balls = await ballsOf(client, id);
    if (match.status === 'finished' || matchFinished(balls)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Match is finished' });
    }
    const next = nextDelivery(balls, [squadFor(match.teamA), squadFor(match.teamB)]);
    const ball: Ball = {
      seq: (balls.at(-1)?.seq ?? 0) + 1,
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
    publish(id, ball); // only after the ball is saved
    addCommentary(id, ball); // runs in the background, never delays the feed
    res.status(201).json({ ball: message(ball), score: inningsScores(balls) });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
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
