import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { attachLive } from '../src/live.js';

const server = app.listen(0);
const wss = attachLive(server);
const port = (server.address() as { port: number }).port;
const email = `live-${Date.now()}@example.com`;
let matchId = 0;

after(async () => {
  await pool.query('DELETE FROM matches WHERE id = $1', [matchId]);
  await pool.query('DELETE FROM users WHERE email = $1', [email]);
  await pool.end();
  wss.close();
  server.close();
});

function connect(since: number) {
  const got: { type: string; seq: number }[] = [];
  const socket = new WebSocket(`ws://localhost:${port}/ws?matchId=${matchId}&since=${since}`);
  socket.onmessage = (e) => {
    const data = JSON.parse(String(e.data));
    if (data.type === 'ball') got.push(data);
  };
  const until = async (count: number) => {
    const end = Date.now() + 1000; // every ball must arrive within 1 second
    while (got.length < count) {
      assert.ok(Date.now() < end, `only ${got.length} of ${count} balls arrived`);
      await new Promise((r) => setTimeout(r, 10));
    }
    return got.map((b) => b.seq);
  };
  return { socket, got, until };
}

test('live feed: fan-out, reconnect and order', async () => {
  const signup = await fetch(`http://localhost:${port}/api/auth/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123', name: 'Live' }),
  });
  const { token } = (await signup.json()) as { token: string };
  await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
  matchId = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('Live A', 'Live B') RETURNING id")).rows[0].id;
  const bowl = () =>
    fetch(`http://localhost:${port}/api/matches/${matchId}/simulate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });

  const first = connect(0);
  const second = connect(0);
  await new Promise((r) => (second.socket.onopen = r));
  await bowl();
  await bowl();
  assert.deepEqual(await first.until(2), [1, 2]);
  assert.deepEqual(await second.until(2), [1, 2]);
  assert.equal(first.got[0]!.type, 'ball');

  // The fan goes offline and misses three balls.
  first.socket.close();
  for (let i = 0; i < 3; i++) await bowl();

  // On reconnect, more balls are bowled while the missed ones are being sent.
  const again = connect(2);
  await Promise.all([bowl(), bowl(), bowl(), bowl()]);
  assert.deepEqual(await again.until(7), [3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(await second.until(9), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  again.socket.close();
  second.socket.close();
});
