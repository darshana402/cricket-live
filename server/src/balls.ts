import type pg from 'pg';
import type { Ball } from './cricket.js';

const BALL = `SELECT seq, innings, over_no AS "over", ball_no AS "ball", batter, bowler,
  runs_bat AS "runsBat", extra_runs AS "extraRuns", extra_type AS "extraType",
  wicket, player_out AS "playerOut", commentary FROM balls`;

export async function ballsOf(db: pg.Pool | pg.PoolClient, matchId: number, since = 0) {
  const result = await db.query<Ball>(`${BALL} WHERE match_id = $1 AND seq > $2 ORDER BY seq`, [matchId, since]);
  return result.rows;
}

// The one shape of a ball that clients receive, over REST and WebSocket.
export const message = (ball: Ball) => ({ type: 'ball' as const, ...ball });
