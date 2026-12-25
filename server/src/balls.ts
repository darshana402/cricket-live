import type pg from 'pg';
import type { Ball } from './cricket.js';

const COLUMNS = `seq, innings, over_no AS "over", ball_no AS "ball", batter, bowler,
  runs_bat AS "runsBat", extra_runs AS "extraRuns", extra_type AS "extraType",
  wicket, player_out AS "playerOut", commentary`;
const BALL = `SELECT ${COLUMNS} FROM balls`;
// The most a reconnecting client is sent: over an hour of play.
const REPLAY_LIMIT = 2000;

export async function ballsOf(db: pg.Pool | pg.PoolClient, matchId: number, since = 0) {
  const result = await db.query<Ball>(`${BALL} WHERE match_id = $1 AND seq > $2 ORDER BY seq`, [matchId, since]);
  return result.rows;
}

// For a reconnecting client: every ball after `since`, including those of a game that has
// ended and moved to history meanwhile. A new client (since 0) gets the current game only.
export async function ballsAfter(db: pg.Pool, matchId: number, since: number) {
  if (!since) return ballsOf(db, matchId);
  const result = await db.query<Ball>(
    `SELECT * FROM (
       SELECT ${COLUMNS} FROM balls WHERE match_id = $1 AND seq > $2
       UNION ALL
       SELECT ${COLUMNS} FROM past_balls WHERE match_id = $1 AND seq > $2
       ORDER BY seq DESC LIMIT $3
     ) missed ORDER BY seq`,
    [matchId, since, REPLAY_LIMIT],
  );
  return result.rows;
}

// The one shape of a ball that clients receive, over REST and WebSocket.
export const message = (ball: Ball) => ({ type: 'ball' as const, ...ball });
