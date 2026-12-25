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

const RULES = `For each cricket ball in the JSON write one short, lively line of commentary (at most 20 words).
Use only that ball's data. Do not mention totals, scores, records, field positions, shot types or any number not in its data.
Reply as JSON: {"lines":[{"seq":1,"line":"..."}]}, one entry per ball, keeping its seq.`;

// Rejects a line that says something the ball data does not: another number, boundary or wicket.
export function isSafeLine(line: string, ball: Ball) {
  const known = new Set([ball.runsBat, ball.extraRuns, ball.runsBat + ball.extraRuns].map(String));
  if (!line || line.length > 200 || !(line.match(/\d+/g) ?? []).every((n) => known.has(n))) return false;
  // The data never says how a batter got out or where the ball went.
  if (/\b(catch\w*|caught|lbw|stumped|run[- ]out|edges?d?|field\w*)\b/i.test(line)) return false;
  if (ball.runsBat !== 6 && /\bsix\b/i.test(line)) return false;
  if (ball.runsBat !== 4 && /\bfour\b/i.test(line)) return false;
  return ball.wicket || !/\b(wicket|out!|bowled him|dismissed)/i.test(line);
}

type Lines = { lines?: { seq: number; line: string }[] };

const LINE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    lines: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { seq: { type: 'INTEGER' }, line: { type: 'STRING' } }, required: ['seq', 'line'] },
    },
  },
  required: ['lines'],
};

function hasLines(value: unknown, seqs: number[]): value is Lines {
  if (!value || typeof value !== 'object' || !Array.isArray((value as Lines).lines)) return false;
  const lines = (value as Lines).lines!;
  return seqs.every((seq) => lines.some((entry) =>
    entry && entry.seq === seq && typeof entry.line === 'string' && entry.line.trim().length > 0,
  ));
}

async function askGemini(input: string): Promise<Lines | null> {
  return generateJson<Lines>(RULES, input, LINE_SCHEMA);
}

// Commentary prefers Groq, then falls back to Gemini if Groq fails or returns incomplete output.
async function askForLines(input: string, seqs: number[], gemini: boolean): Promise<Lines | null> {
  const fallback = async () => (gemini ? askGemini(input) : null);
  const key = process.env.GROQ_API_KEY;
  if (!key) return fallback();

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: RULES }, { role: 'user', content: input }],
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as any;
    if (!res.ok) {
      console.warn(`Commentary AI failed: ${res.status} ${data.error?.code ?? ''}`);
    } else {
      const reply = JSON.parse(data.choices[0].message.content) as unknown;
      if (hasLines(reply, seqs)) return reply;
      console.warn('Commentary AI returned incomplete output');
    }
  } catch (error) {
    console.warn(`Commentary AI unavailable: ${(error as Error).message}`);
  }
  return fallback();
}

async function save(matchId: number, seq: number, commentary: string) {
  await pool.query('UPDATE balls SET commentary = $3 WHERE match_id = $1 AND seq = $2', [matchId, seq, commentary]);
  broadcast(matchId, { type: 'commentary', seq, commentary });
}

// Every ball gets the ready-made line at once. AI lines replace them in groups, because
// the free plan counts requests: one request covers a whole group.
const BATCH = () => Number(process.env.COMMENTARY_BATCH) || 12;
const IDLE_MS = () => Number(process.env.COMMENTARY_IDLE_MS) || 20_000; // send a part group when play pauses

const groups = new Map<number, { balls: Ball[]; gemini: boolean; timer?: NodeJS.Timeout }>();
let queue = Promise.resolve(); // database writes and AI requests happen in order

const then = (task: () => Promise<unknown>) => {
  queue = queue.then(task).then(
    () => {},
    (error) => console.warn(`Commentary not saved: ${(error as Error).message}`),
  );
};

function flush(matchId: number) {
  const group = groups.get(matchId);
  if (!group) return;
  clearTimeout(group.timer);
  groups.delete(matchId);
  then(async () => {
    const data = group.balls.map((b) => ({
      seq: b.seq, bowler: b.bowler, batter: b.batter, runsOffBat: b.runsBat,
      extraRuns: b.extraRuns, extraType: b.extraType, wicket: b.wicket,
    }));
    const reply = await askForLines(JSON.stringify({ balls: data }), group.balls.map((b) => b.seq), group.gemini);
    for (const ball of group.balls) {
      const line = String(reply?.lines?.find((l) => l.seq === ball.seq)?.line ?? '').replace(/\s+/g, ' ').trim();
      if (isSafeLine(line, ball)) await save(matchId, ball.seq, line);
    }
  });
}

// `ai` false: ready-made line only. `gemini` false: never spend the Gemini quota, which chat and Ask need.
export function addCommentary(matchId: number, ball: Ball, { ai = true, gemini = true } = {}) {
  then(() => save(matchId, ball.seq, plainLine(ball)));
  // Extras keep the ready-made line: the AI tends to give those runs to the batter.
  if (!ai || ball.extraType) return;
  const group = groups.get(matchId) ?? { balls: [], gemini };
  groups.set(matchId, group);
  group.balls.push(ball);
  clearTimeout(group.timer);
  if (group.balls.length >= BATCH()) flush(matchId);
  else group.timer = setTimeout(() => flush(matchId), IDLE_MS()).unref();
}
