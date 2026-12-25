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
    <div className="grid items-stretch gap-5 lg:min-h-[620px] lg:grid-cols-[1.45fr_0.55fr]">
      <section className="bg-stadium soft-grid relative isolate flex min-h-[360px] flex-col justify-end overflow-hidden rounded-[28px] p-6 text-white shadow-xl shadow-emerald-950/10 sm:p-10 lg:min-h-full">
        <div className="absolute right-[-7%] top-[-20%] size-72 rounded-full border-[44px] border-white/[0.04]" />
        <div className="absolute right-12 top-12 hidden size-24 rotate-12 rounded-full border border-amber-300/20 lg:block" />
        <p className="relative mb-8 max-w-xl text-5xl font-black leading-[0.95] tracking-[-0.055em] sm:text-6xl lg:text-[72px]">
          Every ball.<br /><span className="text-amber-300">Every roar.</span>
        </p>
        <ul className="relative grid gap-3 sm:grid-cols-3">
          {[
            ['01', 'Live score', 'Every delivery, instantly.'],
            ['02', 'Predict', 'Climb the fan leaderboard.'],
            ['03', 'Join in', 'Chat and ask the match.'],
          ].map(([icon, title, text]) => (
            <li key={title} className="rounded-2xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur-sm">
              <span aria-hidden="true" className="text-xs font-black tracking-[0.2em] text-amber-300">{icon}</span>
              <p className="mt-3 font-bold">{title}</p>
              <p className="mt-1 text-sm leading-5 text-emerald-100/80">{text}</p>
            </li>
          ))}
        </ul>
      </section>
      <form onSubmit={submit} className={`${card} flex min-h-[440px] flex-col justify-center gap-4 p-6 sm:p-8`}>
      <div>
        <p className="mb-2 text-xs font-black uppercase tracking-[0.18em] text-emerald-700">Fan centre</p>
        <h2 className="text-3xl font-black tracking-tight text-slate-950">{signup ? 'Join the match' : 'Welcome back'}</h2>
        <p className="mt-2 text-sm text-slate-500">{signup ? 'Create a fan profile in seconds.' : 'Log in to follow every moment.'}</p>
      </div>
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
