import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { addCommentary, isSafeLine, plainLine } from '../src/commentary.js';
import type { Ball } from '../src/cricket.js';
import { pool } from '../src/db/pool.js';

process.env.GROQ_API_KEY = 'test-key';
process.env.COMMENTARY_BATCH = '3';

const ball = (seq: number, runsBat: number): Ball => ({
  seq, innings: 1, over: 1, ball: seq, batter: 'Ann', bowler: 'Bo', runsBat, extraRuns: 0,
  extraType: null, wicket: false, playerOut: null, commentary: null,
});
let matchId = 0;

after(async () => {
  await pool.query('DELETE FROM matches WHERE id = $1', [matchId]);
  await pool.end();
});

test('one request covers a group of balls, and wrong lines are not used', async () => {
  matchId = (await pool.query("INSERT INTO matches (team_a, team_b) VALUES ('C A', 'C B') RETURNING id")).rows[0].id;
  const balls = [ball(1, 4), ball(2, 0), ball(3, 1)];
  for (const b of balls) {
    await pool.query(
      "INSERT INTO balls (match_id, seq, innings, over_no, ball_no, batter, bowler, runs_bat) VALUES ($1,$2,1,1,$2,'Ann','Bo',$3)",
      [matchId, b.seq, b.runsBat],
    );
  }
  let requests = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    requests++;
    const lines = [{ seq: 1, line: 'Ann cracks a four!' }, { seq: 2, line: 'Ann hits a huge six!' }, { seq: 3, line: 'Ann nudges a single.' }];
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ lines }) } }] }));
  }) as typeof fetch;
  try {
    balls.forEach((b) => addCommentary(matchId, b));
    await new Promise((r) => setTimeout(r, 1000));
  } finally {
    globalThis.fetch = realFetch;
  }
  const saved = (await pool.query('SELECT commentary FROM balls WHERE match_id = $1 ORDER BY seq', [matchId])).rows;
  assert.equal(requests, 1);
  assert.deepEqual(saved.map((r) => r.commentary), ['Ann cracks a four!', plainLine(balls[1]!), 'Ann nudges a single.']);
  assert.ok(!isSafeLine('Ann is out! A wicket', balls[2]!));
  assert.ok(!isSafeLine('A sharp catch!', { ...balls[2]!, wicket: true }));
});

test('Gemini takes over when Groq is unavailable', async () => {
  const balls = [ball(4, 0), ball(5, 1), ball(6, 2)];
  for (const b of balls) {
    await pool.query(
      "INSERT INTO balls (match_id, seq, innings, over_no, ball_no, batter, bowler, runs_bat) VALUES ($1,$2,1,1,$2,'Ann','Bo',$3)",
      [matchId, b.seq, b.runsBat],
    );
  }

  const originalFetch = globalThis.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  let groqRequests = 0;
  let geminiRequests = 0;
  globalThis.fetch = (async (input) => {
    if (String(input).includes('api.groq.com')) {
      groqRequests++;
      return new Response(JSON.stringify({ error: { code: 'quota' } }), { status: 429 });
    }
    geminiRequests++;
    const lines = balls.map((b) => ({ seq: b.seq, line: 'Bo sends another delivery.' }));
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ lines }) }] } }],
    }));
  }) as typeof fetch;
  try {
    balls.forEach((b) => addCommentary(matchId, b));
    await new Promise((r) => setTimeout(r, 1000));
  } finally {
    globalThis.fetch = originalFetch;
    process.env.GEMINI_API_KEY = originalGeminiKey;
  }

  const saved = (await pool.query('SELECT commentary FROM balls WHERE match_id = $1 AND seq >= 4 ORDER BY seq', [matchId])).rows;
  assert.equal(groqRequests, 1);
  assert.equal(geminiRequests, 1);
  assert.deepEqual(saved.map((r) => r.commentary), balls.map(() => 'Bo sends another delivery.'));
});

test('the demo never falls back to Gemini', async () => {
  const originalFetch = globalThis.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  const asked: string[] = [];
  globalThis.fetch = (async (input) => {
    asked.push(new URL(String(input)).host);
    return new Response(JSON.stringify({ error: { code: 'quota' } }), { status: 429 });
  }) as typeof fetch;
  try {
    [ball(4, 0), ball(5, 1), ball(6, 2)].forEach((b) => addCommentary(matchId, b, { gemini: false }));
    await new Promise((r) => setTimeout(r, 1000));
  } finally {
    globalThis.fetch = originalFetch;
    process.env.GEMINI_API_KEY = originalGeminiKey;
  }
  assert.deepEqual(asked, ['api.groq.com']);
});

test('wides, no-balls and leg byes are never sent to the AI', async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return new Response('{}', { status: 500 });
  }) as typeof fetch;
  try {
    (['wide', 'noball', 'legbye'] as const).forEach((extraType, i) =>
      addCommentary(matchId, { ...ball(4 + i, 0), extraRuns: 1, extraType }));
    await new Promise((r) => setTimeout(r, 1000));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(requests, 0);
});
