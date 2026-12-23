// Adds two matches if there are none.
import { pool } from './pool.js';

const { rows } = await pool.query('SELECT count(*)::int AS n FROM matches');
if (rows[0].n === 0) {
  await pool.query(`INSERT INTO matches (team_a, team_b) VALUES
    ('River Hawks', 'Coastal Kings'), ('Hill Strikers', 'Desert Chargers')`);
  console.log('Added 2 matches');
} else console.log('Matches already exist');
await pool.end();
