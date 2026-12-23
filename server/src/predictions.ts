import { Router, type Response } from 'express';
import type pg from 'pg';
import { ballsOf } from './balls.js';
import { type Ball, BUCKETS, type Bucket, openOver, type OverId, overResult, pointsFor } from './cricket.js';
import { pool } from './db/pool.js';

// Called inside the simulate transaction, so the ball and the points are saved together.
export async function scoreOver(client: pg.PoolClient, matchId: number, balls: Ball[], over: OverId) {
  const runs = overResult(balls, over);
  if (runs === null) return;
  for (const bucket of BUCKETS) {
    await client.query(
      `UPDATE predictions SET points = $5
       WHERE match_id = $1 AND innings = $2 AND over_no = $3 AND bucket = $4`,
      [matchId, over.innings, over.over, bucket, pointsFor(bucket, runs)],
    );
  }
}

const notFound = (res: Response) => res.status(404).json({ error: 'Match not found' });

export const predictionsRouter = Router({ mergeParams: true });

// res.locals.matchId is set and checked by the matches router.
predictionsRouter.post('/predictions', async (req, res) => {
  const { user, matchId } = res.locals;
  // Only fans play: an admin decides what happens on each ball.
  if (user.role !== 'fan') return res.status(403).json({ error: 'Only fans can predict' });
  const { innings, over, bucket } = req.body ?? {};
  if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > 20 || !BUCKETS.includes(bucket))
    return res.status(400).json({ error: 'Send innings (1 or 2), over (1-20) and bucket (0-5, 6-10 or 11+)' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Same lock as simulate, so an over cannot start while this is being saved.
    if (!(await client.query('SELECT 1 FROM matches WHERE id = $1 FOR UPDATE', [matchId])).rowCount) {
      await client.query('ROLLBACK');
      return notFound(res);
    }
    const open = openOver(await ballsOf(client, matchId));
    if (open?.innings !== innings || open?.over !== over) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Predictions are not open for that over' });
    }
    const saved = await client.query(
      `INSERT INTO predictions (match_id, user_id, innings, over_no, bucket) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT DO NOTHING RETURNING innings, over_no AS "over", bucket`,
      [matchId, user.id, innings, over, bucket],
    );
    await client.query('COMMIT');
    if (!saved.rowCount) return res.status(409).json({ error: 'You already predicted this over' });
    res.status(201).json({ prediction: saved.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

// Which over is open, and what this user has predicted so far.
predictionsRouter.get('/predictions', async (_req, res) => {
  const { user, matchId } = res.locals;
  if (!(await pool.query('SELECT 1 FROM matches WHERE id = $1', [matchId])).rowCount) return notFound(res);
  const mine = await pool.query<{ innings: number; over: number; bucket: Bucket; points: number | null }>(
    `SELECT innings, over_no AS "over", bucket, points FROM predictions
     WHERE match_id = $1 AND user_id = $2 ORDER BY innings DESC, over_no DESC`,
    [matchId, user.id],
  );
  res.json({ open: openOver(await ballsOf(pool, matchId)), predictions: mine.rows });
});

predictionsRouter.get('/leaderboard', async (_req, res) => {
  const { matchId } = res.locals;
  if (!(await pool.query('SELECT 1 FROM matches WHERE id = $1', [matchId])).rowCount) return notFound(res);
  const rows = await pool.query(
    `SELECT rank() OVER (ORDER BY coalesce(sum(p.points), 0) DESC)::int AS rank,
            u.id AS "userId", u.name, coalesce(sum(p.points), 0)::int AS points
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 GROUP BY u.id, u.name ORDER BY points DESC, u.name`,
    [matchId],
  );
  res.json({ leaderboard: rows.rows });
});
