import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { attachLive } from '../src/live.js';

// Moderation provider responses are stubbed below; tests never use AI quota.
process.env.GEMINI_API_KEY = '';

const server = app.listen(0);
const wss = attachLive(server);
const port = (server.address() as { port: number }).port;
const emails: string[] = [];
let matchId = 0;

after(async () => {
  await pool.query('DELETE FROM matches WHERE id = $1', [matchId]);
  await pool.query('DELETE FROM users WHERE email = ANY($1)', [emails]);
  await pool.end();
  wss.close();
  server.close();
});

async function call(path: string, token?: string, body?: object) {
  const res = await fetch(`http://localhost:${port}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as any };
}

async function newUser(name: string) {
  const email = `${name}-${Date.now()}@example.com`;
  emails.push(email);
  return (await call('/auth/signup', undefined, { email, password: 'secret123', name })).data.token as string;
}

test('chat: realtime, moderation and rate limit', async () => {
  const [a, b] = [await newUser('chat-a'), await newUser('chat-b')];
  matchId = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('Chat A', 'Chat B') RETURNING id")).rows[0].id;
  const path = `/matches/${matchId}/chat`;

  const got: any[] = [];
  const socket = new WebSocket(`ws://localhost:${port}/ws?matchId=${matchId}`);
  socket.onmessage = (e) => got.push(JSON.parse(String(e.data)));
  await new Promise((r) => (socket.onopen = r));

  assert.equal((await call(path, undefined, { text: 'hi' })).status, 401);
  assert.equal((await call(path, a, { text: '   ' })).status, 400);
  assert.equal((await call(path, a, { text: 'Great shot!' })).status, 201);
  assert.equal((await call(path, a, { text: 'you bastard' })).status, 422);

  // 2 used (blocked messages count too), so 3 more are allowed, even when sent together.
  const burst = await Promise.all([1, 2, 3, 4, 5].map((n) => call(path, a, { text: `msg ${n}` })));
  assert.equal(burst.filter((r) => r.status === 201).length, 3);
  assert.equal(burst.filter((r) => r.status === 429).length, 2);
  assert.equal((await call(path, b, { text: 'my own limit' })).status, 201);

  await new Promise((r) => setTimeout(r, 200));
  assert.equal(got.length, 5);
  assert.ok(got.every((m) => m.type === 'chat' && m.name && !m.text.includes('bastard')));
  assert.equal((await call(path, b)).data.messages.length, 5);

  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  try {
    globalThis.fetch = async (input, init) => {
      if (String(input).startsWith('https://generativelanguage.googleapis.com/')) {
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"block":true}' }] } }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return originalFetch(input, init);
    };
    assert.equal((await call(path, b, { text: 'That umpire is a jerk' })).status, 422);

    globalThis.fetch = async (input, init) => {
      if (String(input).startsWith('https://generativelanguage.googleapis.com/')) {
        return new Response('Unavailable', { status: 503 });
      }
      return originalFetch(input, init);
    };
    assert.equal((await call(path, b, { text: 'Maybe that was a poor decision' })).status, 503);
  } finally {
    globalThis.fetch = originalFetch;
    process.env.GEMINI_API_KEY = originalKey;
  }

  assert.equal((await call(path, b)).data.messages.length, 5);
  socket.close();
});
