import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, REFUSAL, simpleQuery } from '../src/ask.js';
import { isSafeLine, plainLine } from '../src/commentary.js';
import type { Ball } from '../src/cricket.js';
import { pool } from '../src/db/pool.js';

const ball = (seq: number, batter: string, runsBat: number, extra: Partial<Ball> = {}): Ball => ({
  seq, innings: 1, over: 1, ball: seq, batter, bowler: 'Bo', runsBat, extraRuns: 0,
  extraType: null, wicket: false, playerOut: null, commentary: null, ...extra,
});
const balls = [ball(1, 'Ann', 4), ball(2, 'Ann', 6), ball(3, 'Raj', 0, { extraRuns: 1, extraType: 'wide' }),
  ball(4, 'Raj', 1), ball(5, 'Raj', 0, { wicket: true, playerOut: 'Raj' })];
const teams = { teamA: 'Reds', teamB: 'Blues' };
const ask = (question: string) => answer(simpleQuery(question)!, teams, balls);

test('answers are calculated from the balls', async () => {
  assert.equal(ask('Who is the top scorer?'), 'Top score: Ann has 10 runs from 2 balls.');
  assert.equal(ask("What's the score?"), 'Reds: 12/1 after 0.4 overs.');
  assert.equal(ask('Who took the most wickets?'), 'Most wickets: Bo has 1 wicket for 12 runs in 0.4 overs.');
  assert.equal(ask('How many sixes?'), 'Reds: 1 six.');
  assert.equal(answer({ intent: 'player_runs', player: 'Zed' }, teams, balls), 'Zed has not batted in this match.');
  assert.equal(answer({ intent: 'unsupported' }, teams, balls), REFUSAL);
  // Questions with extra conditions are not guessed at.
  assert.equal(simpleQuery('Who is the top scorer in the last world cup?'), null);
  await pool.end();
});

test('commentary cannot add numbers of its own', () => {
  assert.ok(isSafeLine('Ann smashes it for 4!', balls[0]!));
  assert.ok(!isSafeLine('Ann brings up 50!', balls[0]!));
  assert.match(plainLine(balls[4]!), /OUT/);
});
