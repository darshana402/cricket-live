// Pure cricket rules: no database, no HTTP.
export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';

export type Outcome = {
  runsBat: number;
  extraRuns: number;
  extraType: ExtraType | null;
  wicket: boolean;
};

export type Ball = Outcome & {
  seq: number;
  innings: number;
  over: number; // 1 is the first over
  ball: number; // legal ball number in the over; a wide or no-ball does not use it up
  batter: string;
  bowler: string;
  playerOut: string | null;
  commentary: string | null;
};

export const MAX_OVERS = 20;

export const isLegal = (b: Outcome) => b.extraType !== 'wide' && b.extraType !== 'noball';

export function score(balls: Outcome[]) {
  const runs = balls.reduce((sum, b) => sum + b.runsBat + b.extraRuns, 0);
  const wickets = balls.filter((b) => b.wicket).length;
  const legal = balls.filter(isLegal).length;
  return {
    runs,
    wickets,
    overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    runRate: legal ? Math.round((runs * 600) / legal) / 100 : 0,
  };
}

export function inningsScores(balls: Ball[]) {
  return [1, 2]
    .filter((n) => balls.some((b) => b.innings === n))
    .map((n) => ({ innings: n, ...score(balls.filter((b) => b.innings === n)) }));
}

function inningsOver(balls: Ball[], innings: number, target: number | null) {
  const s = score(balls.filter((b) => b.innings === innings));
  return s.wickets >= 10 || s.overs === `${MAX_OVERS}.0` || (target !== null && s.runs >= target);
}

const target = (balls: Ball[]) => score(balls.filter((b) => b.innings === 1)).runs + 1;

export const matchFinished = (balls: Ball[]) =>
  balls.some((b) => b.innings === 2) && inningsOver(balls, 2, target(balls));

// Works out who bats and bowls next by replaying the balls of the current innings.
export function nextDelivery(balls: Ball[], squads: [string[], string[]]) {
  let innings = balls.at(-1)?.innings ?? 1;
  if (innings === 1 && balls.length && inningsOver(balls, 1, null)) innings = 2;

  const batting = squads[innings - 1]!;
  const bowling = squads[2 - innings]!.slice(-5);
  let striker = 0;
  let other = 1;
  let nextIn = 2;
  let legal = 0;

  for (const b of balls.filter((x) => x.innings === innings)) {
    if (b.wicket) striker = nextIn++;
    const ran = b.extraType === 'wide' || b.extraType === 'noball' ? b.runsBat : b.runsBat + b.extraRuns;
    if (ran % 2 === 1) [striker, other] = [other, striker];
    if (isLegal(b) && ++legal % 6 === 0) [striker, other] = [other, striker];
  }

  const over = Math.floor(legal / 6) + 1;
  return {
    innings,
    over,
    ball: (legal % 6) + 1,
    batter: batting[striker]!,
    nonStriker: batting[other]!,
    bowler: bowling[(over - 1) % bowling.length]!,
  };
}

export function randomOutcome(random = Math.random): Outcome {
  const r = random() * 100;
  const make = (runsBat: number, extraRuns = 0, extraType: ExtraType | null = null, wicket = false) => ({
    runsBat,
    extraRuns,
    extraType,
    wicket,
  });
  if (r < 34) return make(0);
  if (r < 64) return make(1);
  if (r < 72) return make(2);
  if (r < 73) return make(3);
  if (r < 84) return make(4);
  if (r < 89) return make(6);
  if (r < 92) return make(0, 1, 'wide');
  if (r < 93) return make(0, 1, 'noball');
  if (r < 95) return make(0, 1, 'legbye');
  return make(0, 0, null, true);
}

// Predictions
export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];
export type OverId = { innings: number; over: number };

export const bucketFor = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

// 10 for the right bucket, 3 for the one next to it.
export const pointsFor = (guess: Bucket, runs: number) =>
  [10, 3, 0][Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(bucketFor(runs)))]!;

// The one over fans can predict now: the next one that has not started.
export function openOver(balls: Ball[]): OverId | null {
  const last = balls.at(-1);
  if (!last) return { innings: 1, over: 1 };
  if (matchFinished(balls)) return null;
  const inningsEnded = last.innings === 1 && inningsOver(balls, 1, null);
  if (!inningsEnded && last.over < MAX_OVERS) return { innings: last.innings, over: last.over + 1 };
  return last.innings === 1 ? { innings: 2, over: 1 } : null;
}

// An over ends after 6 legal balls, or earlier if the innings ends during it.
export function overResult(balls: Ball[], { innings, over }: OverId) {
  const bowled = balls.filter((b) => b.innings === innings && b.over === over);
  const ended =
    bowled.filter(isLegal).length === 6 ||
    (bowled.length > 0 && inningsOver(balls, innings, innings === 2 ? target(balls) : null));
  return ended ? score(bowled).runs : null;
}

// Who won, or null while the match is still being played.
export function resultOf(balls: Ball[], teamA: string, teamB: string) {
  if (!matchFinished(balls)) return null;
  const first = score(balls.filter((b) => b.innings === 1));
  const second = score(balls.filter((b) => b.innings === 2));
  const by = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (second.runs > first.runs) return `${teamB} won by ${by(10 - second.wickets, 'wicket')}`;
  if (first.runs > second.runs) return `${teamA} won by ${by(first.runs - second.runs, 'run')}`;
  return 'Match tied';
}
