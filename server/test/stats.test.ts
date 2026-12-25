import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { checkReply } from '../src/ask.js';
import type { Ball } from '../src/cricket.js';
import { pool } from '../src/db/pool.js';
import { search } from '../src/stats.js';

after(() => pool.end());

const ball = (seq: number, over: number, batter: string, bowler: string, runsBat: number, more: Partial<Ball> = {}): Ball => ({
  seq, innings: 1, over, ball: seq, batter, bowler, runsBat, extraRuns: 0,
  extraType: null, wicket: false, playerOut: null, commentary: null, ...more,
});
const balls = [
  ball(1, 1, 'Ann', 'Bo', 4), ball(2, 1, 'Ann', 'Bo', 6), ball(3, 1, 'Raj', 'Bo', 0, { extraRuns: 1, extraType: 'wide' }),
  ball(4, 2, 'Raj', 'Cy', 1), ball(5, 2, 'Raj', 'Cy', 0, { wicket: true, playerOut: 'Raj' }),
];
const teams = { teamA: 'Reds', teamB: 'Blues' };

test('searches count the balls', () => {
  assert.equal(search({ metric: 'runs', overFrom: 1 }, teams, balls), 'Reds: 11 runs in over 1.');
  assert.equal(search({ metric: 'runs', lastOvers: 1 }, teams, balls), "Reds: 1 run in over 2 (Reds's innings).");
  assert.equal(search({ metric: 'runs', batter: 'Ann', bowler: 'Bo' }, teams, balls), 'Ann: 10 runs against Bo.');
  assert.equal(search({ metric: 'runs', groupBy: 'bowler', order: 'least' }, teams, balls), 'Fewest: Cy, with 1 run.');
  assert.equal(search({ metric: 'ball_by_ball', overFrom: 2 }, teams, balls), 'Reds over 2: 1, W.');
  assert.match(search({ metric: 'dismissal', batter: 'Raj' }, teams, balls), /^Raj, Reds over 2, bowled by Cy\./);
  assert.equal(search({ metric: 'sixes', innings: 2 }, teams, balls), 'Blues have not batted yet in this game.');
});

test('the AI reply is checked before it is used', () => {
  const fixed = checkReply({ intent: 'search', metric: 'runs', player: 'bowler', order: 'most' }, ['Ann'])!;
  assert.equal(fixed.search!.groupBy, 'bowler');
  assert.equal(checkReply({ intent: 'search', metric: 'fours', player: 'Blues' }, ['Ann'], teams)!.search!.innings, 2);
  assert.equal(checkReply({ intent: 'search', metric: 'runs', player: 'Ann' }, ['Ann'])!.search!.batter, 'Ann');
  assert.deepEqual(checkReply({ intent: 'search', metric: 'runs', batter: 'Zed' }, ['Ann']), { intent: 'unsupported' });
  assert.equal(checkReply({ intent: 'search', metric: 'catches' }, ['Ann']), null);
  assert.equal(checkReply({ intent: 'search', metric: 'runs', overFrom: 99 }, ['Ann'])!.search!.overFrom, undefined);
});
