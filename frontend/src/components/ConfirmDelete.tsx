import { useEffect } from "react";

type ConfirmDeleteProps = {
  open: boolean;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
};

export function ConfirmDelete({
  open,
  message,
  onCancel,
  onConfirm,
  busy = false,
}: ConfirmDeleteProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="confirm-root" role="presentation">
      <button
        type="button"
        className="confirm-backdrop"
        aria-label="Cancel delete"
        onClick={onCancel}
      />
      <div
        className="confirm"
        role="alertdialog"
        aria-modal="true"
        aria-describedby="confirm-message"
      >
        <p id="confirm-message" className="confirm__message">
          {message}
        </p>
        <div className="confirm__actions">
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={onConfirm}
            disabled={busy}
          >
            Delete
          </button>
        </div>
      </div>
      <style>{`
        .confirm-root {
          position: fixed;
          inset: 0;
          z-index: 50;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: var(--space-5);
        }
        .confirm-backdrop {
          position: absolute;
          inset: 0;
          border: none;
          padding: 0;
          background: rgba(7, 59, 76, 0.35);
          cursor: default;
        }
        .confirm {
          position: relative;
          z-index: 1;
          width: min(420px, 100%);
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-5);
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
        }
        .confirm__message {
          margin: 0;
          font-size: var(--text-body);
          line-height: 1.45;
          color: var(--color-ink);
        }
        .confirm__actions {
          display: flex;
          justify-content: flex-end;
          gap: var(--space-2);
        }
        .btn {
          border: none;
          border-radius: var(--radius-control);
          padding: var(--space-2) var(--space-4);
          font-size: var(--text-body);
          cursor: pointer;
        }
        .btn:disabled {
          opacity: 0.6;
          cursor: default;
        }
        .btn--ghost {
          background: transparent;
          color: var(--color-ink);
        }
        .btn--ghost:hover {
          background: var(--color-well);
        }
        .btn--danger {
          background: var(--color-raspberry-text);
          color: #ffffff;
        }
        .btn--danger:hover:not(:disabled) {
          filter: brightness(0.95);
        }
      `}</style>
    </div>
  );
}
