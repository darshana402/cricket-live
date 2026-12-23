import { useCallback, useEffect, useState } from 'react';
import type { Session } from './api';
import { Auth } from './Auth';
import { MatchList, MatchPage } from './Matches';
import { link } from './ui';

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
    <div className="mx-auto max-w-2xl p-4">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-emerald-800">Cricket Live</h1>
        {session && (
          <p className="text-sm">
            {session.user.name} ({session.user.role}) ·{' '}
            <button className={link} onClick={logout}>Log out</button>
          </p>
        )}
      </header>
      <main>
        {!session ? (
          <Auth onLogin={login} />
        ) : matchId === null ? (
          <MatchList session={session} onExpired={logout} onOpen={openMatch} />
        ) : (
          <MatchPage session={session} onExpired={logout} id={matchId} onBack={showList} />
        )}
      </main>
    </div>
  );
}
