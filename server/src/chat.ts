import { Router } from 'express';
import { pool } from './db/pool.js';
import { broadcast } from './live.js';
import { moderate } from './moderation.js';

const LIMIT = 5;
const WINDOW_MS = 10_000;
const recent = new Map<number, number[]>(); // user id -> times of recent messages

// Checked and recorded in one step, so parallel requests cannot slip past the limit.
function allow(userId: number, now = Date.now()) {
  const times = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  const ok = times.length < LIMIT;
  if (ok) times.push(now);
  recent.set(userId, times);
  return ok;
}

const FIELDS = `c.id, c.user_id AS "userId", u.name, c.text, c.created_at AS "createdAt"`;

export const chatRouter = Router({ mergeParams: true });

const matchExists = async (id: number) =>
  Boolean((await pool.query('SELECT 1 FROM matches WHERE id = $1', [id])).rowCount);

chatRouter.get('/chat', async (_req, res) => {
  const { matchId } = res.locals;
  if (!(await matchExists(matchId))) return res.status(404).json({ error: 'Match not found' });
  const result = await pool.query(
    `SELECT ${FIELDS} FROM chat_messages c JOIN users u ON u.id = c.user_id
     WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT 50`,
    [matchId],
  );
  res.json({ messages: result.rows.reverse() });
});

chatRouter.post('/chat', async (req, res) => {
  const { user, matchId } = res.locals;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 300) return res.status(400).json({ error: 'Message must be 1-300 characters' });
  if (!(await matchExists(matchId))) return res.status(404).json({ error: 'Match not found' });
  if (!allow(user.id)) return res.status(429).json({ error: 'Too fast. You can send 5 messages per 10 seconds.' });
  const moderation = await moderate(text);
  if (moderation === 'block') return res.status(422).json({ error: 'Message blocked: please keep the chat friendly.' });
  if (moderation === 'unavailable') {
    return res.status(503).json({ error: 'Chat moderation is temporarily unavailable. Please try again.' });
  }

  const result = await pool.query(
    `WITH c AS (INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3) RETURNING *)
     SELECT ${FIELDS} FROM c JOIN users u ON u.id = c.user_id`,
    [matchId, user.id, text],
  );
  const message = result.rows[0];
  broadcast(matchId, { type: 'chat', ...message });
  res.status(201).json({ message });
});
