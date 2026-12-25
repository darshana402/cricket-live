export const card = 'surface-card rounded-2xl p-4 sm:p-5';
export const input =
  'w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10';
export const button =
  'rounded-xl bg-[#14532d] px-4 py-2.5 font-bold text-white shadow-sm transition hover:-translate-y-px hover:bg-[#166534] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:translate-y-0 disabled:opacity-50';
export const link = 'rounded-lg px-1 font-bold text-emerald-800 underline decoration-emerald-800/20 underline-offset-4 focus-visible:outline-2 focus-visible:outline-emerald-700';

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
      {message}{' '}
      {onRetry && (
        <button className="font-medium underline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
