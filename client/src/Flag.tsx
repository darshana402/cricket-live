// Small drawings of the flags: Windows has no flag emojis, so these look the same everywhere.
const India = () => (
  <svg viewBox="0 0 48 48" className="size-full">
    <rect width="48" height="16" fill="#ff9933" />
    <rect y="16" width="48" height="16" fill="#fff" />
    <rect y="32" width="48" height="16" fill="#138808" />
    <g fill="none" stroke="#000080">
      <circle cx="24" cy="24" r="6.4" strokeWidth="1.2" />
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d="M17.6 24h12.8" strokeWidth="0.55" transform={`rotate(${i * 15} 24 24)`} />
      ))}
    </g>
    <circle cx="24" cy="24" r="1.3" fill="#000080" />
  </svg>
);

// Nepal's flag is two pennants, not a rectangle, so it sits on white inside the circle.
const Nepal = () => (
  <svg viewBox="0 0 48 48" className="size-full bg-white">
    <path d="M13 6 39 23H24l15 19H13Z" fill="#dc143c" stroke="#003893" strokeWidth="2.2" strokeLinejoin="round" />
    {/* moon */}
    <path d="M15.5 16.5a5.5 5.5 0 0 0 11 0 6.5 4 0 0 1-11 0Z" fill="#fff" />
    <circle cx="21" cy="17.5" r="2.2" fill="#fff" />
    {/* sun */}
    <path fill="#fff" d={Array.from({ length: 24 }, (_, i) => {
      const angle = (i * Math.PI) / 12;
      const r = i % 2 ? 3.4 : 5.6;
      return `${i ? 'L' : 'M'}${(21 + r * Math.cos(angle)).toFixed(2)} ${(33.5 + r * Math.sin(angle)).toFixed(2)}`;
    }).join('') + 'Z'} />
  </svg>
);

const flags: Partial<Record<string, () => React.JSX.Element>> = { India, Nepal };

const initials = (team: string) =>
  team.includes(' ') ? team.split(' ').map((word) => word[0]).join('') : team.slice(0, 3).toUpperCase();

// The team name is always written beside the circle, so screen readers skip it.
export function TeamBadge({ team, second }: { team: string; second: boolean }) {
  const Flag = flags[team];
  return (
    <span
      aria-hidden="true"
      className={`grid size-12 shrink-0 place-items-center overflow-hidden rounded-full text-lg font-black shadow-md ring-2 ring-white/70 ${Flag ? '' : second ? 'bg-sky-300 text-sky-950' : 'bg-amber-300 text-amber-950'}`}
    >
      {Flag ? <Flag /> : initials(team)}
    </span>
  );
}
