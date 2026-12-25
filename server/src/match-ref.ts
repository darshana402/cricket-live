import { pool } from './db/pool.js';

export type MatchRef = { id: number; slug: string | null };

export async function resolveMatchRef(value: unknown): Promise<MatchRef | null> {
  const ref = String(value ?? '');
  if (!/^[1-9]\d{0,8}$/.test(ref) && ref !== 'demo') return null;
  const result = await pool.query<MatchRef>(
    'SELECT id, slug FROM matches WHERE (slug = $1 OR id = $2::int) AND NOT removed LIMIT 1',
    [ref, /^[1-9]\d{0,8}$/.test(ref) ? Number(ref) : 0],
  );
  return result.rows[0] ?? null;
}
