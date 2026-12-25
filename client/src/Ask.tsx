import { useState, type FormEvent } from 'react';
import { api, ApiError, type Session } from './api';
import { button, ErrorBox, input, link } from './ui';
import { speak, useVoice } from './useVoice';

const SUGGESTED = [
  "What is the score?",
  'Who is batting?',
  'Who is bowling?',
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the partnership?',
  'Who was the last wicket?',
  'How many runs in this over?',
  'What was the biggest over?',
  'How many boundaries?',
  'How many dot balls?',
  'What is the run rate?',
  'How many runs are needed?',
  'Who won the match?',
];

export function Ask({ session, id, onExpired }: { session: Session; id: number | 'demo'; onExpired: () => void }) {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);

  async function ask(text: string, spoken = false) {
    if (!text.trim() || busy) return;
    setQuestion(text);
    setBusy(true);
    setError('');
    setResult('');
    try {
      const { answer } = await api<{ answer: string }>(`/matches/${id}/ask`, session.token, { question: text });
      setResult(answer);
      if (spoken) speak(answer); // a spoken question gets a spoken answer
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError((e as Error).message);
    }
    setBusy(false);
  }

  const voice = useVoice((text) => void ask(text, true), setError);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };

  return (
    <>
      <form onSubmit={submit} className="flex gap-2">
        <input
          aria-label="Your question"
          value={question}
          maxLength={200}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything about this match"
          className={input}
        />
        {voice.supported && (
          <button
            type="button"
            aria-label={voice.listening ? 'Stop listening' : 'Ask by voice'}
            aria-pressed={voice.listening}
            title={voice.listening ? 'Stop listening' : 'Ask by voice'}
            className={`shrink-0 rounded-xl border px-3 text-lg focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-50 ${voice.listening ? 'live-pulse border-red-300 bg-red-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
            onClick={() => { setError(''); voice.toggle(); }}
            disabled={busy}
          >
            <span aria-hidden="true">{voice.listening ? '⏹️' : '🎤'}</span>
          </button>
        )}
        <button className={button} disabled={busy}>{busy ? 'Looking…' : 'Ask'}</button>
      </form>
      {voice.listening && <p className="mt-2 text-sm text-slate-600">Listening… ask your question.</p>}
      <p role="status" className="mt-2 font-medium">{result}</p>
      {error && <ErrorBox message={error} />}
      <ul aria-label="Suggested questions" className="mt-3 flex flex-wrap gap-2">
        {SUGGESTED.slice(0, all ? undefined : 6).map((text) => (
          <li key={text}>
            <button
              type="button"
              className="rounded-full bg-emerald-50 px-3 py-1 text-sm text-emerald-900 ring-1 ring-emerald-900/15 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-50"
              onClick={() => ask(text)}
              disabled={busy}
            >
              {text}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={`${link} mt-2 self-start text-sm`} aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? 'Show fewer questions' : 'More questions'}
      </button>
    </>
  );
}
