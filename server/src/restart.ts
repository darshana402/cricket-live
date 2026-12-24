import { pool } from './db/pool.js';
import { broadcast } from './live.js';

const RESTART_MS = () => Number(process.env.RESTART_MS) || 60_000;
const pending = new Set<number>();

// Saves the finished game to history and clears the match for a new one.
export async function reset(matchId: number) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query("SELECT 1 FROM matches WHERE id = $1 AND status = 'finished' FOR UPDATE", [matchId]);
    if (!found.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query('INSERT INTO past_balls SELECT *, now() FROM balls WHERE match_id = $1', [matchId]);
    await client.query('INSERT INTO past_predictions SELECT *, now() FROM predictions WHERE match_id = $1', [matchId]);
    await client.query(
      `UPDATE matches SET status = 'live',
         seq_base = coalesce((SELECT max(seq) FROM balls WHERE match_id = $1), seq_base) WHERE id = $1`,
      [matchId],
    );
    await client.query('INSERT INTO past_chat_messages SELECT *, now() FROM chat_messages WHERE match_id = $1', [matchId]);
    await client.query('DELETE FROM chat_messages WHERE match_id = $1', [matchId]);
    await client.query('DELETE FROM balls WHERE match_id = $1', [matchId]);
    await client.query('DELETE FROM predictions WHERE match_id = $1', [matchId]);
    await client.query('COMMIT');
    broadcast(matchId, { type: 'reset' });
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export function scheduleRestart(matchId: number, then: (matchId: number) => void) {
  if (pending.has(matchId)) return;
  pending.add(matchId);
  setTimeout(() => {
    pending.delete(matchId);
    reset(matchId)
      .then((done) => done && then(matchId))
      .catch((error) => console.error(`Could not restart match ${matchId}: ${error.message}`));
  }, RESTART_MS()).unref();
}
