// Usage: npm run make-admin -- someone@example.com
import { pool } from './pool.js';

const email = process.argv[2]?.toLowerCase();
const result = await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
console.log(result.rowCount ? `${email} is now an admin` : 'No user with that email. Sign up first.');
await pool.end();
