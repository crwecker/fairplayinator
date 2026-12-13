import { useSession } from '../app/session';

export function Toasts() {
  const { toasts, dismissToast } = useSession();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${t.kind === 'error' ? 'bg-rose-700 text-white' : 'bg-ink text-white'}`}
        >
          <button className="text-left" onClick={() => dismissToast(t.id)}>
            {t.text}
          </button>
          {t.action && (
            <button
              className="shrink-0 font-bold text-amber-300 underline-offset-2 hover:underline"
              onClick={() => {
                dismissToast(t.id);
                t.action?.run();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
