import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { card } from './ui';

export type Tab = { key: string; icon: string; label: string; content: (visible: boolean) => ReactNode };

// The headings switch between the parts. All parts stay loaded, so nothing typed is lost.
export function TabCard({ name, tabs, start, className = '' }: { name: string; tabs: Tab[]; start?: string; className?: string }) {
  const [chosen, setChosen] = useState<string>();
  // Until someone picks a heading, `start` decides, so it can follow the game.
  const active = [chosen, start].find((k) => tabs.some((t) => t.key === k)) ?? tabs[0]!.key;
  const id = useId();

  function move(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = tabs[(tabs.findIndex((t) => t.key === active) + step + tabs.length) % tabs.length]!;
    setChosen(next.key);
    document.getElementById(`${id}-tab-${next.key}`)?.focus();
  }

  return (
    <section className={`${card} flex min-h-0 flex-col ${className}`}>
      <div role="tablist" aria-label={name} className="mb-4 flex shrink-0 gap-1 rounded-xl bg-slate-100 p-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            id={`${id}-tab-${tab.key}`}
            role="tab"
            type="button"
            aria-selected={tab.key === active}
            aria-controls={`${id}-panel-${tab.key}`}
            tabIndex={tab.key === active ? 0 : -1}
            onClick={() => setChosen(tab.key)}
            onKeyDown={move}
            className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-2 py-2 text-sm font-black focus-visible:outline-2 focus-visible:outline-emerald-700 sm:text-base ${tab.key === active ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}
          >
            <span aria-hidden="true">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div key={tab.key} role="tabpanel" id={`${id}-panel-${tab.key}`} aria-labelledby={`${id}-tab-${tab.key}`} hidden={tab.key !== active} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {tab.content(tab.key === active)}
        </div>
      ))}
    </section>
  );
}
