// Creates the database if it is missing, then creates the tables.
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from '../config.js';

async function connect(connectionString: string) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  return client;
}

async function createDatabase() {
  const url = new URL(config.databaseUrl);
  const dbName = url.pathname.slice(1);
  url.pathname = '/postgres';
  const admin = await connect(url.toString());
  await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(dbName)}`);
  console.log(`Created database ${dbName}`);
  await admin.end();
}

const db = await connect(config.databaseUrl).catch(async (error: { code?: string }) => {
  if (error.code !== '3D000') throw error; // 3D000: the database does not exist
  await createDatabase();
  return connect(config.databaseUrl);
});
await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
await db.end();
console.log('Tables are ready');
