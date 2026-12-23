import { useState, type FormEvent } from 'react';
import { api, ApiError, type Session } from './api';
import { button, card, ErrorBox, input } from './ui';

export function Ask({ session, id, onExpired }: { session: Session; id: number; onExpired: () => void }) {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError('');
    setResult('');
    try {
      setResult((await api<{ answer: string }>(`/matches/${id}/ask`, session.token, { question })).answer);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <section className={card}>
      <h3 className="mb-2 text-lg font-bold">✨ Ask the match</h3>
      <form onSubmit={submit} className="flex gap-2">
        <input
          aria-label="Your question"
          value={question}
          maxLength={200}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Who is the top scorer?"
          className={input}
        />
        <button className={button} disabled={busy}>{busy ? 'Looking…' : 'Ask'}</button>
      </form>
      <p role="status" className="mt-2">{result}</p>
      {error && <ErrorBox message={error} />}
    </section>
  );
}
