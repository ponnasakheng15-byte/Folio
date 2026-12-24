import { useEffect, useRef } from 'react';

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

  useEffect(() => {
    if (open) {
      confirmBtnRef.current?.focus();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-lg border border-[#34343c] bg-[#202024] p-5 shadow-2xl shadow-black/50"
      >
        <h2 id="confirm-dialog-title" className="text-base font-semibold text-[#f3f4f6]">
          {title}
        </h2>
        <p id="confirm-dialog-desc" className="mt-2 text-sm leading-relaxed text-[#a1a3ab]">
          {description}
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[#34343c] bg-[#27272d] px-3.5 py-1.5 text-sm font-medium text-[#dcddde] transition-colors hover:bg-[#313138] focus-visible:outline-2 focus-visible:outline-[#7c3aed]"
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium text-white transition-colors focus-visible:outline-2 focus-visible:outline-[#a78bfa] ${
              destructive
                ? 'bg-[#dc2626] hover:bg-[#b91c1c]'
                : 'bg-[#7c3aed] hover:bg-[#6d28d9]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
