import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { authRouter, requireAuth } from './auth.js';
import { matchesRouter } from './matches.js';

export const app = express();
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRouter);
app.use('/api/matches', requireAuth, matchesRouter);

app.use('/api', (_req, res) => void res.status(404).json({ error: 'Not found' }));

app.use(express.static(fileURLToPath(new URL('../../client/dist', import.meta.url))));

app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong' : 'Invalid request' });
});
