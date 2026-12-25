import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextDelivery, type Ball } from '../src/cricket.js';
import { squadFor } from '../src/squads.js';

test('every team has 11 different players', () => {
  for (const team of ['India', 'Pakistan', 'Nepal', 'Australia', 'New Zealand'])
    assert.equal(new Set(squadFor(team)).size, 11, team);
});

test('striker and non-striker change ends after one run', () => {
  const squads: [string[], string[]] = [squadFor('India'), squadFor('Nepal')];
  const first = nextDelivery([], squads);
  const single: Ball = { ...first, seq: 1, runsBat: 1, extraRuns: 0, extraType: null, wicket: false, playerOut: null, commentary: null };
  const next = nextDelivery([single], squads);
  assert.equal(next.batter, first.nonStriker);
  assert.equal(next.nonStriker, first.batter);
});
