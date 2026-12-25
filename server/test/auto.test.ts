import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { attachLive } from '../src/live.js';
import { stopAutoPlay } from '../src/matches.js';

process.env.AUTO_MS = '100'; // fast for the test; the app uses 3000
process.env.AUTO_LEAVE_MS = '100';

const server = app.listen(0);
const wss = attachLive(server);
const base = `http://localhost:${(server.address() as { port: number }).port}/api`;
const emails: string[] = [];
let matchId = 0;

after(async () => {
  stopAutoPlay();
  await new Promise((r) => setTimeout(r, 500));
  await pool.query('DELETE FROM matches WHERE id = $1', [matchId]);
  await pool.query('DELETE FROM users WHERE email = ANY($1)', [emails]);
  await pool.end();
  wss.close();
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
  const email = `auto-${role}-${Date.now()}@example.com`;
  emails.push(email);
  const { data } = await call('/auth/signup', undefined, { email, password: 'secret123', name: role });
  await pool.query('UPDATE users SET role = $2 WHERE email = $1', [email, role]);
  return data.token as string;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('auto play: admin only, bowls by itself, stops', async () => {
  const [admin, fan] = [await newUser('admin'), await newUser('fan')];
  matchId = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('Auto A', 'Auto B') RETURNING id")).rows[0].id;
  const path = `/matches/${matchId}`;
  const count = async () => (await call(`${path}/balls`, fan)).data.balls.length as number;

  assert.equal((await call(`${path}/auto`, fan, { on: true })).status, 403);
  assert.equal((await call(`${path}/auto`, admin, {})).status, 400);
  assert.equal((await call(`${path}/auto`, admin, { on: true })).data.auto, true);
  await call(`${path}/auto`, admin, { on: true }); // a second Start changes nothing
  await wait(1000);
  const bowled = await count();
  assert.ok(bowled >= 3 && bowled <= 10, `bowled ${bowled}`);

  assert.equal((await call(`${path}/auto`, admin, { on: false })).data.auto, false);
  await wait(800); // let a ball that was already being saved finish, even on a busy machine
  const stopped = await count();
  await wait(500);
  assert.equal(await count(), stopped);
});

test('a match plays while a fan is watching, unless an admin stopped it', async () => {
  const [admin, fan] = [await newUser('admin'), await newUser('fan')];
  const id = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('Fan A', 'Fan B') RETURNING id")).rows[0].id;
  const count = async () => (await call(`/matches/${id}/balls`, fan)).data.balls.length as number;
  const open = async (extra: string) => {
    const socket = new WebSocket(`${base.replace('http', 'ws').replace('/api', '')}/ws?matchId=${id}${extra}`);
    await new Promise((r) => (socket.onopen = r));
    return socket;
  };
  try {
    const plain = await open(''); // a plain connection never starts a match
    await wait(500);
    assert.equal(await count(), 0);

    let watcher = await open('&watch=1');
    await wait(800);
    assert.ok((await count()) >= 2);

    watcher.close(); // the last fan leaves
    await wait(500);
    const paused = await count();
    await wait(500);
    assert.equal(await count(), paused);

    watcher = await open('&watch=1');
    await call(`/matches/${id}/auto`, admin, { on: false });
    await wait(300);
    const stopped = await count();
    watcher.close();
    watcher = await open('&watch=1'); // a returning fan does not undo the admin's Stop
    await wait(500);
    assert.equal(await count(), stopped);
    watcher.close();
    plain.close();
  } finally {
    stopAutoPlay();
    await wait(300);
    await pool.query('DELETE FROM matches WHERE id = $1', [id]);
  }
});
