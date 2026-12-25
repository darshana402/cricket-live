// Answers free-form questions. The AI only says what to look for; every number is counted here.
import { type Ball, isLegal } from './cricket.js';

export const METRICS = ['runs', 'balls', 'wickets', 'fours', 'sixes', 'boundaries', 'dots', 'extras', 'wides',
  'noballs', 'legbyes', 'strike_rate', 'economy', 'dismissal', 'ball_by_ball'] as const;
export const GROUPS = ['batter', 'bowler', 'over'] as const;

export type Search = {
  metric: (typeof METRICS)[number];
  innings?: number;
  overFrom?: number;
  overTo?: number;
  lastOvers?: number;
  batter?: string;
  bowler?: string;
  groupBy?: (typeof GROUPS)[number];
  order?: 'most' | 'least';
};
type Teams = { teamA: string; teamB: string };

const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : word === 'six' ? 'es' : 's'}`;
const total = (balls: Ball[], value: (b: Ball) => number) => balls.reduce((sum, b) => sum + value(b), 0);
const rate = (runs: number, balls: number, per: number) => (balls ? Math.round((runs * per * 100) / balls) / 100 : 0);
const conceded = (b: Ball) => b.runsBat + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extraRuns : 0);
const faced = (b: Ball) => b.extraType !== 'wide';

// `who` decides whose runs count: a batter's own, a bowler's conceded, or the whole team's.
function measure(metric: Search['metric'], balls: Ball[], who: 'batter' | 'bowler' | 'team') {
  const runs = total(balls, who === 'batter' ? (b) => b.runsBat : who === 'bowler' ? conceded : (b) => b.runsBat + b.extraRuns);
  const count = (test: (b: Ball) => boolean) => balls.filter(test).length;
  switch (metric) {
    case 'runs': return runs;
    case 'balls': return count(who === 'batter' ? faced : isLegal);
    case 'wickets': return count((b) => b.wicket);
    case 'fours': return count((b) => b.runsBat === 4);
    case 'sixes': return count((b) => b.runsBat === 6);
    case 'boundaries': return count((b) => b.runsBat === 4 || b.runsBat === 6);
    case 'dots': return count((b) => b.runsBat + b.extraRuns === 0);
    case 'extras': return total(balls, (b) => b.extraRuns);
    case 'wides': return count((b) => b.extraType === 'wide');
    case 'noballs': return count((b) => b.extraType === 'noball');
    case 'legbyes': return count((b) => b.extraType === 'legbye');
    case 'strike_rate': return rate(total(balls, (b) => b.runsBat), count(faced), 100);
    case 'economy': return rate(total(balls, conceded), count(isLegal), 6);
    default: return 0;
  }
}

const UNIT: Partial<Record<Search['metric'], string>> = {
  runs: 'run', balls: 'ball', wickets: 'wicket', fours: 'four', sixes: 'six', boundaries: 'boundary',
  dots: 'dot ball', extras: 'extra run', wides: 'wide', noballs: 'no-ball', legbyes: 'leg bye',
};
const say = (metric: Search['metric'], n: number) => {
  if (metric === 'strike_rate') return `a strike rate of ${n}`;
  if (metric === 'economy') return `an economy of ${n} runs an over`;
  return metric === 'boundaries' ? `${n} ${n === 1 ? 'boundary' : 'boundaries'}` : many(n, UNIT[metric]!);
};

const outcome = (b: Ball) =>
  b.wicket ? 'W' : b.extraType ? `${b.runsBat + b.extraRuns} (${b.extraType})` : String(b.runsBat);

export function search(q: Search, teams: Teams, balls: Ball[]): string {
  const team = (innings: number) => (innings === 1 ? teams.teamA : teams.teamB);
  const all = [...new Set(balls.map((b) => b.innings))];
  // "The last few overs" means of one innings: the one named, or the one being played.
  const innings = q.innings ?? (q.lastOvers ? all.at(-1) : undefined);
  const inInnings = balls.filter((b) => !innings || b.innings === innings);
  if (innings && !inInnings.length) return `${team(innings)} have not batted yet in this game.`;
  const newest = Math.max(0, ...inInnings.map((b) => b.over));
  const from = q.lastOvers ? Math.max(1, newest - q.lastOvers + 1) : q.overFrom;
  const to = q.lastOvers ? newest : (q.overTo ?? q.overFrom);
  const found = inInnings.filter((b) =>
    (!from || b.over >= from) && (!to || b.over <= to) &&
    (!q.batter || b.batter === q.batter) && (!q.bowler || b.bowler === q.bowler));

  const where = [
    from ? (from === to ? `in over ${from}` : `in overs ${from}-${to}`) : '',
    q.batter && q.bowler ? `against ${q.bowler}` : '',
    innings ? `(${team(innings)}'s innings)` : '',
  ].filter(Boolean).join(' ');
  const end = where ? ` ${where}` : '';
  if (!found.length) {
    const who = q.batter ?? q.bowler;
    return who ? `${who} has no ${q.batter ? 'batting' : 'bowling'} record${end} so far.` : `No balls have been bowled${end} yet.`;
  }

  if (q.metric === 'dismissal') {
    const outs = found.filter((b) => b.wicket);
    if (!outs.length) return q.batter ? `${q.batter} is not out${end}.` : `No wickets have fallen${end}.`;
    return `${outs.map((b) => `${b.playerOut}, ${team(b.innings)} over ${b.over}, bowled by ${b.bowler}`).join('; ')}. The data does not record how a batter got out.`;
  }
  if (q.metric === 'ball_by_ball') {
    if (!from || from !== to) return 'Name one over, for example: what happened in over 5?';
    return [...new Set(found.map((b) => b.innings))]
      .map((n) => `${team(n)} over ${from}: ${found.filter((b) => b.innings === n).map(outcome).join(', ')}`)
      .join('; ') + '.';
  }

  const who = q.batter || q.groupBy === 'batter' ? 'batter' : q.bowler || q.groupBy === 'bowler' ? 'bowler' : 'team';

  if (q.groupBy) {
    const groups = new Map<string, Ball[]>();
    for (const b of found) {
      const key = q.groupBy === 'over' ? `${team(b.innings)} over ${b.over}` : b[q.groupBy];
      groups.set(key, [...(groups.get(key) ?? []), b]);
    }
    let rows = [...groups].map(([name, own]) => ({ name, own, value: measure(q.metric, own, who) }));
    // A rate from one or two balls says little, so ask for at least six when anyone has them.
    if (q.metric === 'strike_rate' || q.metric === 'economy') {
      const enough = rows.filter((r) => r.own.length >= 6);
      if (enough.length) rows = enough;
    }
    const best = (q.order === 'least' ? Math.min : Math.max)(...rows.map((r) => r.value));
    const names = rows.filter((r) => r.value === best).map((r) => r.name);
    const shown = names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', ');
    const isRate = q.metric === 'strike_rate' || q.metric === 'economy';
    const word = q.order === 'least' ? (isRate ? 'Lowest' : 'Fewest') : isRate ? 'Highest' : 'Most';
    return `${word}${end}: ${shown}, with ${say(q.metric, best)}${names.length > 1 ? ' each' : ''}.`;
  }

  // With no player and no innings named, give each team its own figure.
  const subject = q.batter ?? q.bowler;
  if (!subject && !innings)
    return [...new Set(found.map((b) => b.innings))]
      .map((n) => `${team(n)}: ${say(q.metric, measure(q.metric, found.filter((b) => b.innings === n), who))}`)
      .join('; ') + `${end}.`;
  return `${subject ?? team(innings!)}: ${say(q.metric, measure(q.metric, found, who))}${end}.`;
}
