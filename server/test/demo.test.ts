import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { ballsAfter } from '../src/balls.js';
import { pool } from '../src/db/pool.js';
import { demoStep } from '../src/matches.js';

const { rows } = await pool.query<{ id: number }>("INSERT INTO matches (team_a, team_b) VALUES ('Loop A', 'Loop B') RETURNING id");
const id = rows[0]!.id;
after(async () => {
  await pool.query('DELETE FROM matches WHERE id = $1', [id]);
  await pool.end();
});

const balls = async () => (await pool.query<{ seq: number }>('SELECT seq FROM balls WHERE match_id = $1 ORDER BY seq', [id])).rows;

test('the demo loop starts a new game at once, with seq still rising', async () => {
  assert.equal(await demoStep(id), true);
  assert.equal(await demoStep(id), true);
  await pool.query("UPDATE matches SET status = 'finished' WHERE id = $1", [id]);
  assert.equal(await demoStep(id), true);
  assert.deepEqual(await balls(), [{ seq: 3 }]);
  // A client that last saw ball 1 also gets ball 2, from the game that has ended.
  assert.deepEqual((await ballsAfter(pool, id, 1)).map((b) => b.seq), [2, 3]);
  assert.deepEqual((await ballsAfter(pool, id, 0)).map((b) => b.seq), [3]);
});
