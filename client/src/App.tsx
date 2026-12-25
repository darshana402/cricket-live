import { useCallback, useEffect, useState } from 'react';
import type { Session } from './api';
import { Auth } from './Auth';
import { MatchList, MatchPage } from './Matches';

const KEY = 'cricket-live-session';

const saved = (): Session | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};

const matchInAddress = () => {
  const id = location.hash.match(/^#\/match\/([^/]+)$/)?.[1];
  return id === 'demo' || /^\d+$/.test(id ?? '') ? (id === 'demo' ? id : Number(id)) : null;
};
const openMatch = (id: number | 'demo') => (location.hash = `/match/${id}`);
const showList = () => (location.hash = '');

export function App() {
  const [session, setSession] = useState(saved);
  const [matchId, setMatchId] = useState(matchInAddress);

  useEffect(() => {
    const onChange = () => setMatchId(matchInAddress());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const login = (next: Session) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setSession(next);
  };
  const logout = useCallback(() => {
    localStorage.removeItem(KEY);
    setSession(null);
    showList();
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#12372d]/95 text-white shadow-lg shadow-emerald-950/10 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <h1 className="flex items-center gap-3 text-xl font-black tracking-tight sm:text-2xl">
            <span aria-hidden="true" className="relative grid size-9 place-items-center rounded-full border border-amber-300/40 bg-amber-300 text-sm text-emerald-950 shadow-inner">
              <span className="absolute size-5 rotate-[-24deg] rounded-full border border-dashed border-emerald-950/70" />
              <span className="relative">C</span>
            </span>
            <span>CRICK<span className="text-amber-300">LIVE</span></span>
          </h1>
          {session && (
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden max-w-40 truncate text-right font-medium text-emerald-100 sm:block">
                {session.user.name}
                <span className="ml-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider">{session.user.role}</span>
              </span>
              <button
                className="rounded-full border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
                onClick={logout}
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        {!session ? (
          <Auth onLogin={login} />
        ) : matchId === null ? (
          <MatchList session={session} onExpired={logout} onOpen={openMatch} />
        ) : (
          <MatchPage session={session} onExpired={logout} id={matchId} onBack={showList} />
        )}
      </main>
      <footer className="border-t border-slate-200/70 px-4 py-5 text-center text-xs font-medium text-slate-500">
        CRICKLIVE · Every ball, every roar
      </footer>
    </div>
  );
}
