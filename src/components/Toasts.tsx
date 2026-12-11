import { useSession } from '../app/session';

export function Toasts() {
  const { toasts, dismissToast } = useSession();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismissToast(t.id)}
          className={`pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${t.kind === 'error' ? 'bg-rose-700 text-white' : 'bg-ink text-white'}`}
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}
