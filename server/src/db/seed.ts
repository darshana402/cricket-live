// Makes sure the three matches exist. Safe to run again and again.
import { reset } from '../restart.js';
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

for (const [teamA, teamB] of [['India', 'Nepal'], ['Australia', 'New Zealand'], ['India', 'Pakistan']]) {
  const added = await pool.query(
    `INSERT INTO matches (team_a, team_b)
     SELECT $1::text, $2::text WHERE NOT EXISTS (SELECT 1 FROM matches WHERE team_a = $1 AND team_b = $2)`,
    [teamA, teamB],
  );
  if (added.rowCount) console.log(`Added ${teamA} vs ${teamB}`);
}
await pool.end();
