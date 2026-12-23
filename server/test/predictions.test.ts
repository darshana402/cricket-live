import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { app } from '../src/app.js';
import { pointsFor } from '../src/cricket.js';
import { pool } from '../src/db/pool.js';

const server = app.listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}/api`;
const emails: string[] = [];
let matchId = 0;

after(async () => {
  await pool.query('DELETE FROM matches WHERE id = $1', [matchId]);
  await pool.query('DELETE FROM users WHERE email = ANY($1)', [emails]);
  await pool.end();
  server.close();
});

async function call(path: string, token?: string, body?: object) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as any };
}

async function newUser(name: string, role: 'fan' | 'admin' = 'fan') {
  const email = `${name}-${Date.now()}@example.com`;
  emails.push(email);
  const { data } = await call('/auth/signup', undefined, { email, password: 'secret123', name });
  await pool.query('UPDATE users SET role = $2 WHERE email = $1', [email, role]);
  return data.token as string;
}

test('points: 10 exact, 3 next bucket, 0 otherwise', () => {
  assert.deepEqual([5, 6, 11].map((runs) => pointsFor('0-5', runs)), [10, 3, 0]);
  assert.deepEqual([5, 10, 11].map((runs) => pointsFor('6-10', runs)), [3, 10, 3]);
});

test('predict, lock, score and rank', async () => {
  const admin = await newUser('admin', 'admin');
  const [right, near, wrong] = [await newUser('right'), await newUser('near'), await newUser('wrong')];
  matchId = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('Pred A', 'Pred B') RETURNING id")).rows[0].id;
  const path = `/matches/${matchId}`;
  const predict = (token: string, over: number, bucket: string) =>
    call(`${path}/predictions`, token, { innings: 1, over, bucket });
  const bowl = (body: object) => call(`${path}/simulate`, admin, body);

  assert.equal((await predict(right, 2, '0-5')).status, 409); // not the next over
  assert.equal((await predict(right, 1, '7')).status, 400);
  assert.equal((await predict(admin, 1, '0-5')).status, 403);
  assert.equal((await predict(right, 1, '6-10')).status, 201);
  assert.equal((await predict(right, 1, '0-5')).status, 409); // one per over
  assert.equal((await predict(near, 1, '0-5')).status, 201);
  assert.equal((await predict(wrong, 1, '11+')).status, 201);

  await bowl({ runsBat: 4 });
  const late = await newUser('late');
  assert.equal((await predict(late, 1, '6-10')).status, 409); // locked
  assert.equal((await predict(late, 2, '0-5')).status, 201); // next over is open

  // Over 1: 4 + wide + 2 + 0,0,0,0 = 7 runs. The wide does not end the over early.
  await bowl({ extraType: 'wide' });
  await bowl({ runsBat: 2 });
  for (let i = 0; i < 3; i++) await bowl({ runsBat: 0 });
  assert.equal((await call(`${path}/predictions`, right)).data.predictions[0].points, null);
  await bowl({ runsBat: 0 });

  const board = (await call(`${path}/leaderboard`, right)).data.leaderboard;
  assert.deepEqual(
    board.map((r: any) => [r.rank, r.name, r.points]),
    [[1, 'right', 10], [2, 'near', 3], [2, 'wrong', 3], [4, 'late', 0]],
  );
  assert.equal((await call('/matches/999999999/leaderboard', right)).status, 404);
});
