export const card = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-emerald-900/10';
export const input =
  'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700';
export const button =
  'rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50';
export const link = 'rounded font-medium text-emerald-800 underline focus-visible:outline-2 focus-visible:outline-emerald-700';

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
