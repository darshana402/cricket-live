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

const matchInAddress = () => Number(location.hash.match(/^#\/match\/(\d+)$/)?.[1]) || null;
const openMatch = (id: number) => (location.hash = `/match/${id}`);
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
      <header className="bg-stadium text-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4">
          <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
            <span aria-hidden="true" className="size-6 rounded-full border-y-2 border-dashed border-white/80 bg-red-600" />
            Cricket <span className="text-amber-300">Live</span>
          </h1>
          {session && (
            <p className="flex items-center gap-3 text-sm">
              <span>{session.user.name} ({session.user.role})</span>
              <button
                className="rounded-full bg-white/15 px-3 py-1 font-medium hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"
                onClick={logout}
              >
                Log out
              </button>
            </p>
          )}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col p-4">
        {!session ? (
          <Auth onLogin={login} />
        ) : matchId === null ? (
          <MatchList session={session} onExpired={logout} onOpen={openMatch} />
        ) : (
          <MatchPage session={session} onExpired={logout} id={matchId} onBack={showList} />
        )}
      </main>
      <footer className="bg-stadium p-3 text-center text-sm text-emerald-100">Ball by ball, as it happens.</footer>
    </div>
  );
}
