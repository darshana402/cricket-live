import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { app } from '../src/app.js';
import { resultOf, type Ball } from '../src/cricket.js';
import { pool } from '../src/db/pool.js';

process.env.RESTART_MS = '500'; // the app waits 60000

const server = app.listen(0);
const base = `http://localhost:${(server.address() as { port: number }).port}/api`;
const email = `restart-${Date.now()}@example.com`;
let matchId = 0;

after(async () => {
  await pool.query('DELETE FROM matches WHERE id = $1', [matchId]);
  await pool.query('DELETE FROM users WHERE email = $1', [email]);
  await pool.end();
  server.close();
});

test('announces the winner, then starts again with seq still rising', async () => {
  const signup = await fetch(`${base}/auth/signup`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123', name: 'Restart' }),
  });
  const { token } = (await signup.json()) as { token: string };
  await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
  matchId = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('Re A', 'Re B') RETURNING id")).rows[0].id;
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const bowl = () => fetch(`${base}/matches/${matchId}/simulate`, { method: 'POST', headers, body: '{"wicket":true}' });
  const mine = async () =>
    ((await (await fetch(`${base}/matches`, { headers })).json()) as any).matches.find((m: any) => m.id === matchId);

  const chat = `${base}/matches/${matchId}/chat`;
  assert.equal((await fetch(chat, { method: 'POST', headers, body: '{"text":"Good game"}' })).status, 201);

  // Team A: all out for 0. Team B: all out for 0 too.
  for (let i = 0; i < 20; i++) assert.equal((await bowl()).status, 201);
  assert.equal((await mine()).result, 'Match tied');

  await new Promise((r) => setTimeout(r, 1200));
  const fresh = await mine();
  assert.equal(fresh.status, 'live');
  assert.deepEqual(fresh.score, []);
  const next = (await (await bowl()).json()) as any;
  assert.equal(next.ball.seq, 21);
  assert.equal(next.ball.innings, 1);
  const kept = await pool.query('SELECT count(*)::int AS n FROM past_balls WHERE match_id = $1', [matchId]);
  assert.equal(kept.rows[0].n, 20);
  assert.deepEqual(((await (await fetch(chat, { headers })).json()) as any).messages, []);
  const oldChat = await pool.query('SELECT text FROM past_chat_messages WHERE match_id = $1', [matchId]);
  assert.equal(oldChat.rows[0].text, 'Good game');
});

test('says who won and by how much', () => {
  const ball = (innings: number, runsBat: number) =>
    ({ innings, runsBat, extraRuns: 0, extraType: null, wicket: false }) as Ball;
  assert.equal(resultOf([ball(1, 4), ball(2, 6)], 'A', 'B'), 'B won by 10 wickets');
  assert.equal(resultOf([ball(1, 4)], 'A', 'B'), null);
});
