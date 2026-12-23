import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { app } from '../src/app.js';
import { score, type Outcome } from '../src/cricket.js';
import { pool } from '../src/db/pool.js';

const server = app.listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}/api`;
const emails: string[] = [];
let testMatch = 0;

after(async () => {
  await pool.query('DELETE FROM matches WHERE id = $1', [testMatch]);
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

async function newUser(role: 'fan' | 'admin') {
  const email = `${role}-${Date.now()}@example.com`;
  emails.push(email);
  const { data } = await call('/auth/signup', undefined, { email, password: 'secret123', name: role });
  await pool.query('UPDATE users SET role = $2 WHERE email = $1', [email, role]);
  return data.token as string;
}

test('wides and no-balls add runs but are not legal balls', () => {
  const ball = (runsBat: number, extraType: Outcome['extraType'] = null): Outcome =>
    ({ runsBat, extraType, extraRuns: extraType ? 1 : 0, wicket: false });
  const s = score([ball(4), ball(0, 'wide'), ball(2, 'noball'), ball(0, 'legbye')]);
  assert.deepEqual(s, { runs: 9, wickets: 0, overs: '0.2', runRate: 27 });
});

test('simulate a full match', async () => {
  const fan = await newUser('fan');
  const admin = await newUser('admin');
  testMatch = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('Test A', 'Test B') RETURNING id")).rows[0].id;
  const path = `/matches/${testMatch}`;

  assert.equal((await call('/matches')).status, 401);
  assert.equal((await call(`${path}/simulate`, fan, {})).status, 403);
  assert.equal((await call(`${path}/simulate`, admin, { runsBat: 5 })).status, 400);

  // Two calls at once must still get different seq numbers.
  const both = await Promise.all([call(`${path}/simulate`, admin, {}), call(`${path}/simulate`, admin, {})]);
  assert.deepEqual(both.map((r) => r.data.ball.seq).sort(), [1, 2]);

  let status = 201;
  while (status === 201) status = (await call(`${path}/simulate`, admin, {})).status;
  assert.equal(status, 409);

  const { balls } = (await call(`${path}/balls`, fan)).data;
  balls.forEach((b: any, i: number) => assert.equal(b.seq, i + 1));
  assert.ok(balls.every((b: any) => b.type === 'ball' && b.over <= 20 && b.ball <= 6));
  assert.equal((await call(`${path}/balls?since=10`, fan)).data.balls[0].seq, 11);

  const match = (await call('/matches', fan)).data.matches.find((m: any) => m.id === testMatch);
  assert.equal(match.status, 'finished');
  assert.equal(match.score.length, 2);
});
