import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { pool } from './db/pool.js';

export type User = { id: number; email: string; name: string; role: 'fan' | 'admin' };

const sign = (user: User) => jwt.sign({ sub: String(user.id) }, config.jwtSecret, { expiresIn: '7d' });
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export const authRouter = Router();

authRouter.post('/signup', async (req, res) => {
  const email = text(req.body?.email).toLowerCase();
  const name = text(req.body?.name);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email' });
  if (!name || name.length > 50) return res.status(400).json({ error: 'Name must be 1-50 characters' });
  if (password.length < 6 || Buffer.byteLength(password) > 72)
    return res.status(400).json({ error: 'Password must be 6-72 characters' });

  // The role is never read from the request: every new account is a fan.
  const result = await pool.query<User>(
    `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role`,
    [email, name, await bcrypt.hash(password, 10)],
  );
  const user = result.rows[0];
  if (!user) return res.status(409).json({ error: 'Email is already registered' });
  res.status(201).json({ token: sign(user), user });
});

authRouter.post('/login', async (req, res) => {
  const email = text(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = await pool.query<User & { password_hash: string }>(
    'SELECT id, email, name, role, password_hash FROM users WHERE email = $1',
    [email],
  );
  const row = result.rows[0];
  if (!row || !(await bcrypt.compare(password, row.password_hash)))
    return res.status(401).json({ error: 'Wrong email or password' });

  const { password_hash: _hidden, ...user } = row;
  res.json({ token: sign(user), user });
});

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  let id: number;
  try {
    const payload = jwt.verify(token ?? '', config.jwtSecret, { algorithms: ['HS256'] });
    id = Number((payload as jwt.JwtPayload).sub);
  } catch {
    return res.status(401).json({ error: 'Please log in' });
  }
  // Read the role from the database, so a role change works immediately.
  const result = await pool.query<User>('SELECT id, email, name, role FROM users WHERE id = $1', [id]);
  if (!result.rows[0]) return res.status(401).json({ error: 'Please log in' });
  res.locals.user = result.rows[0];
  next();
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.user?.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}
