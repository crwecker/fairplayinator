/** A small confirm sheet for destructive actions (bottom sheet on phones, dialog on desktop). */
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
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Confirm delete">
      <div className="card-surface w-full max-w-sm p-5">
        <p className="font-semibold">{text}</p>
        <p className="mt-1 text-sm text-muted">{hint}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-ghost" onClick={onCancel} autoFocus>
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
