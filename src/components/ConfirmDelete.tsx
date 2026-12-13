import { useEffect, useRef, type KeyboardEvent } from 'react';

/**
 * A small confirm sheet for destructive actions (bottom sheet on phones, dialog on
 * desktop). Escape or a backdrop click cancels; focus moves in on open, stays inside
 * while open, and returns to whatever opened it.
 */
export function ConfirmDelete({
  text,
  hint = 'You can undo it, or restore it later.',
  onCancel,
  onConfirm,
}: {
  text: string;
  hint?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    cancelBtn.current?.focus();
    return () => {
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key !== 'Tab' || !panel.current) return;
    const focusable = [...panel.current.querySelectorAll<HTMLElement>('button, [href], input, [tabindex]:not([tabindex="-1"])')];
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      onKeyDown={onKeyDown}
    >
      <div ref={panel} className="card-surface w-full max-w-sm p-5" role="dialog" aria-modal="true" aria-labelledby="confirm-delete-text">
        <p id="confirm-delete-text" className="font-semibold">
          {text}
        </p>
        <p className="mt-1 text-sm text-muted">{hint}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button ref={cancelBtn} className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn bg-rose-600 text-white hover:bg-rose-700" onClick={onConfirm}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
