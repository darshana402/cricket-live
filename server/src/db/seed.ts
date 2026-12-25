// Makes sure the demo match (India vs Nepal) exists. Safe to run again and again.
import { reset } from '../restart.js';
import { squadFor } from '../squads.js';
import { pool } from './pool.js';

// Matches that were created under the first, made-up team names.
const renames = [
  ['River Hawks', 'India', 'Nepal'],
  ['Hill Strikers', 'Australia', 'New Zealand'],
];
for (const [oldName, teamA, teamB] of renames) {
  const { rows } = await pool.query<{ id: number }>('SELECT id FROM matches WHERE team_a = $1', [oldName]);
  for (const { id } of rows) {
    // The game in progress has the old players, so it is saved to history and starts again.
    await pool.query("UPDATE matches SET status = 'finished' WHERE id = $1", [id]);
    await reset(id);
    await pool.query('UPDATE matches SET team_a = $2, team_b = $3 WHERE id = $1', [id, teamA, teamB]);
    console.log(`Match ${id} is now ${teamA} vs ${teamB}`);
  }
}

for (const [teamA, teamB] of [['India', 'Nepal']]) {
  const added = await pool.query(
    `INSERT INTO matches (team_a, team_b)
     SELECT $1::text, $2::text WHERE NOT EXISTS (SELECT 1 FROM matches WHERE team_a = $1 AND team_b = $2)`,
    [teamA, teamB],
  );
  if (added.rowCount) console.log(`Added ${teamA} vs ${teamB}`);
}

// The app now shows only the demo match. The other two are hidden, not deleted.
const hidden = await pool.query(
  `UPDATE matches SET removed = true
   WHERE NOT removed AND (team_a, team_b) IN (('Australia', 'New Zealand'), ('India', 'Pakistan'))`,
);
if (hidden.rowCount) console.log(`Hid ${hidden.rowCount} old matches`);

// The required public demo match is a stable alias for one of the seeded matches.
const demo = await pool.query(
  `UPDATE matches SET slug = 'demo'
   WHERE id = (
     SELECT id FROM matches WHERE team_a = 'India' AND team_b = 'Nepal'
     ORDER BY id LIMIT 1
   ) AND slug IS NULL
   RETURNING id`,
);
if (demo.rowCount) console.log('Match demo is ready');
// A game that was started with other player names begins again, so old and new names never mix.
const games = await pool.query<{ id: number; teamA: string; teamB: string }>(
  'SELECT id, team_a AS "teamA", team_b AS "teamB" FROM matches',
);
for (const { id, teamA, teamB } of games.rows) {
  const stale = await pool.query('SELECT 1 FROM balls WHERE match_id = $1 AND NOT (batter = ANY($2)) LIMIT 1', [
    id,
    [...squadFor(teamA), ...squadFor(teamB)],
  ]);
  if (!stale.rowCount) continue;
  await pool.query("UPDATE matches SET status = 'finished' WHERE id = $1", [id]);
  await reset(id);
  console.log(`Match ${id} starts again with the new players`);
}
await pool.end();
