import { useState, type FormEvent } from 'react';
import { api, type Session } from './api';
import { button, card, ErrorBox, link } from './ui';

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
        className="w-full rounded-lg border border-slate-300 px-3 py-2 focus-visible:outline-2 focus-visible:outline-emerald-700"
      />
    </label>
  );

  return (
    <form onSubmit={submit} className={`${card} mx-auto max-w-sm space-y-3`}>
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
  );
}
