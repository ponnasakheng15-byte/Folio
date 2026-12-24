import { useEffect, useRef } from 'react';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  destructive = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const { rendered, phase } = useAnimatedPresence(open, 300);

  useEffect(() => {
    if (open) {
      confirmBtnRef.current?.focus();
    }
  }, [open]);

  if (!rendered) return null;

  return (
    <div
      className={`${
        phase === 'closing' ? 'animate-backdrop-exit pointer-events-none' : 'animate-backdrop'
      } fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay)] p-4 backdrop-blur-[2px]`}
      role="presentation"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={(e) => e.stopPropagation()}
        className={`${
          phase === 'closing' ? 'animate-modal-exit' : 'animate-modal'
        } w-full max-w-sm rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl shadow-black/40`}
      >
        <h2 id="confirm-dialog-title" className="text-base font-semibold text-[var(--text-heading)]">
          {title}
        </h2>
        <p id="confirm-dialog-desc" className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          {description}
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="motion-press rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className={`motion-press rounded-md px-3.5 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              destructive
                ? 'bg-[var(--danger)] text-white hover:bg-[var(--danger-hover)]'
                : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
