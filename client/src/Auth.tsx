import { useState, type FormEvent } from 'react';
import { api, type Session } from './api';
import { button, card, ErrorBox, input, link } from './ui';

export function Auth({ onLogin }: { onLogin: (session: Session) => void }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onLogin(await api<Session>(`/auth/${signup ? 'signup' : 'login'}`, undefined, form));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const field = (label: string, name: string, type: string, autoComplete: string) => (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        required
        minLength={name === 'password' && signup ? 6 : undefined}
        className={input}
      />
    </label>
  );

  return (
    <div className="grid gap-4 lg:flex-1 lg:grid-cols-[1.4fr_1fr]">
      <section className="bg-stadium flex flex-col justify-center gap-6 rounded-2xl p-8 text-white">
        <p className="text-4xl font-black leading-tight sm:text-5xl">
          Every ball.<br /><span className="text-amber-300">Every roar.</span>
        </p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {[
            ['🏏', 'Live score', 'Updates ball by ball.'],
            ['🎯', 'Predict', 'Guess the runs in an over and climb the leaderboard.'],
            ['💬', 'Chat and ask', 'Talk with fans and ask about the match.'],
          ].map(([icon, title, text]) => (
            <li key={title} className="rounded-xl bg-white/10 p-4">
              <span aria-hidden="true" className="text-2xl">{icon}</span>
              <p className="mt-2 font-bold">{title}</p>
              <p className="text-sm text-emerald-100">{text}</p>
            </li>
          ))}
        </ul>
      </section>
      <form onSubmit={submit} className={`${card} flex flex-col justify-center gap-3`}>
      <h2 className="text-lg font-semibold">{signup ? 'Create account' : 'Log in'}</h2>
      {signup && field('Name', 'name', 'text', 'name')}
      {field('Email', 'email', 'email', 'email')}
      {field('Password', 'password', 'password', signup ? 'new-password' : 'current-password')}
      {error && <ErrorBox message={error} />}
      <button className={`${button} w-full`} disabled={busy}>
        {busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}
      </button>
      <p className="text-center text-sm">
        {signup ? 'Already have an account?' : 'New here?'}{' '}
        <button type="button" className={link} onClick={() => { setSignup(!signup); setError(''); }}>
          {signup ? 'Log in' : 'Create account'}
        </button>
      </p>
      </form>
    </div>
  );
}
