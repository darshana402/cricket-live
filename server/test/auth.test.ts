import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import express from 'express';
import { app } from '../src/app.js';
import { requireAdmin, requireAuth } from '../src/auth.js';
import { pool } from '../src/db/pool.js';

// A throwaway admin-only route, used to check the role rules.
const probe = express();
probe.get('/admin', requireAuth, requireAdmin, (_req, res) => void res.json({ ok: true }));

const server = app.listen(0);
const probeServer = probe.listen(0);
const url = (s: typeof server) => `http://localhost:${(s.address() as { port: number }).port}`;

const email = `test-${Date.now()}@example.com`;
const post = (path: string, body: object) =>
  fetch(url(server) + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const admin = (token?: string) =>
  fetch(url(probeServer) + '/admin', { headers: token ? { authorization: `Bearer ${token}` } : {} });

after(async () => {
  await pool.query('DELETE FROM users WHERE email = $1', [email]);
  await pool.end();
  server.close();
  probeServer.close();
});

test('signup, login and roles', async () => {
  const signup = await post('/api/auth/signup', { email, password: 'secret123', name: 'Test', role: 'admin' });
  assert.equal(signup.status, 201);
  const { token, user } = (await signup.json()) as { token: string; user: Record<string, unknown> };
  assert.equal(user.role, 'fan');
  assert.equal('password_hash' in user, false);

  assert.equal((await post('/api/auth/signup', { email, password: 'secret123', name: 'Test' })).status, 409);
  assert.equal((await post('/api/auth/signup', { email: 'bad', password: '1', name: '' })).status, 400);
  assert.equal((await post('/api/auth/login', { email, password: 'wrong' })).status, 401);
  assert.equal((await post('/api/auth/login', { email, password: 'secret123' })).status, 200);

  assert.equal((await admin()).status, 401);
  assert.equal((await admin('not-a-token')).status, 401);
  assert.equal((await admin(token)).status, 403);
  await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
  assert.equal((await admin(token)).status, 200);
});
