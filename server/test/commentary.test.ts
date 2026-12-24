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
