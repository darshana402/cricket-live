import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type ChatMessage, type Session } from './api';
import { button, card, ErrorBox, input } from './ui';

export function Chat({ session, id, live, connected, onExpired }: {
  session: Session; id: number; live: ChatMessage[]; connected: boolean; onExpired: () => void;
}) {
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  // Loaded again after every reconnect, to pick up messages sent while offline.
  useEffect(() => {
    api<{ messages: ChatMessage[] }>(`/matches/${id}/chat`, session.token)
      .then((d) => setHistory(d.messages))
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onExpired() : setError(e.message)));
  }, [id, session.token, connected, onExpired]);

  const messages = [...new Map([...history, ...live].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { message } = await api<{ message: ChatMessage }>(`/matches/${id}/chat`, session.token, { text });
      setHistory((old) => [...old, message]);
      setText('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired();
      else setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <section className={card}>
      <h3 className="mb-2 text-lg font-bold">💬 Fan chat</h3>
      <ul ref={list} role="log" aria-label="Chat messages" tabIndex={0} className="mb-2 h-64 space-y-2 overflow-y-auto rounded-xl bg-emerald-50 p-3 text-sm">
        {!messages.length && <li className="text-slate-600">No messages yet. Say hello!</li>}
        {messages.map((m) => (
          <li key={m.id} className={`w-fit max-w-[85%] rounded-xl px-3 py-1.5 break-words ${m.userId === session.user.id ? 'ml-auto bg-emerald-200' : 'bg-white'}`}>
            <strong>{m.userId === session.user.id ? 'You' : m.name}:</strong> {m.text}
          </li>
        ))}
      </ul>
      {error && <ErrorBox message={error} />}
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input
          aria-label="Chat message"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message"
          className={input}
        />
        <button className={button} disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
      </form>
    </section>
  );
}
