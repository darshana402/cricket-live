import { generateJson } from './ai.js';
import type { Ball } from './cricket.js';
import { pool } from './db/pool.js';
import { broadcast } from './live.js';

// Ready-made line, used when the AI is off, busy or says something it should not.
export function plainLine(b: Ball) {
  const who = `${b.bowler} to ${b.batter}`;
  if (b.wicket) return `${who}: OUT! ${b.playerOut} has to go.`;
  if (b.extraType === 'wide') return `${who}: wide, one extra run.`;
  if (b.extraType === 'noball') return `${who}: no ball${b.runsBat ? `, and ${b.runsBat} off the bat` : ''}.`;
  if (b.extraType) return `${who}: they sneak a ${b.extraType === 'bye' ? 'bye' : 'leg bye'}.`;
  if (b.runsBat === 6) return `${who}: SIX! That has gone all the way.`;
  if (b.runsBat === 4) return `${who}: FOUR! Racing to the boundary.`;
  if (b.runsBat === 0) return `${who}: no run.`;
  return `${who}: ${b.runsBat} run${b.runsBat > 1 ? 's' : ''} taken.`;
}

const RULES = `Write one short, lively line of cricket commentary (at most 20 words) about the single ball in the JSON.
Use only what is in the JSON. Do not mention totals, scores, records, field positions, shot types or any number not in the JSON.`;

// Rejects a line that contains a number the ball data does not have.
export function isSafeLine(line: string, ball: Ball) {
  const known = new Set([ball.runsBat, ball.extraRuns, ball.runsBat + ball.extraRuns].map(String));
  return line.length > 0 && line.length <= 200 && (line.match(/\d+/g) ?? []).every((n) => known.has(n));
}

async function write(ball: Ball) {
  const data = {
    bowler: ball.bowler, batter: ball.batter, runsOffBat: ball.runsBat,
    extraRuns: ball.extraRuns, extraType: ball.extraType, wicket: ball.wicket,
  };
  const reply = await generateJson<{ line: string }>(RULES, JSON.stringify(data), {
    type: 'OBJECT', properties: { line: { type: 'STRING' } }, required: ['line'],
  });
  const line = String(reply?.line ?? '').replace(/\s+/g, ' ').trim();
  return isSafeLine(line, ball) ? line : plainLine(ball);
}

async function save(matchId: number, ball: Ball, commentary: string) {
  await pool.query('UPDATE balls SET commentary = $3 WHERE match_id = $1 AND seq = $2', [matchId, ball.seq, commentary]);
  broadcast(matchId, { type: 'commentary', seq: ball.seq, commentary });
}

// One AI request at a time, in the background. If balls arrive faster than the AI can
// write, the extra ones get the ready-made line, which also saves the free quota.
let queue = Promise.resolve();
let waiting = 0;

export function addCommentary(matchId: number, ball: Ball) {
  const report = (error: unknown) => console.warn(`Commentary not saved: ${(error as Error).message}`);
  if (waiting >= 3) return void save(matchId, ball, plainLine(ball)).catch(report);
  waiting++;
  queue = queue
    .then(async () => save(matchId, ball, await write(ball)))
    .catch(report)
    .finally(() => void waiting--);
}
