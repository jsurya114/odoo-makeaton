// Native accessible confirmation dialog for destructive or irreversible actions.
import { useEffect, useRef } from 'react';

/** Props for a controlled confirmation prompt. */
type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className="m-auto w-11/12 max-w-md rounded-card bg-surface p-6 text-ink shadow-xl backdrop:bg-ink/40"
    >
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="mt-2 text-sm text-muted">{description}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button
          className="min-h-11 rounded-xl border border-line bg-surface transition hover:bg-brand-50 px-4 text-sm font-medium"
          onClick={onCancel}
        >
          {cancelLabel}
        </button>
        <button
          className="min-h-11 rounded-xl bg-danger px-4 text-sm font-semibold text-white"
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
