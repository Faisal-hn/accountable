import { useEffect, type ReactNode } from "react";

type DialogProps = {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
};

export function Dialog({ title, open, onClose, children }: DialogProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="dialog-root" role="presentation">
      <button
        type="button"
        className="dialog-backdrop"
        aria-label="Close dialog"
        onClick={onClose}
      />
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
      >
        <h2 id="dialog-title" className="dialog__title">
          {title}
        </h2>
        {children}
      </div>
      <style>{`
        .dialog-root {
          position: fixed;
          inset: 0;
          z-index: 40;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: var(--space-5);
        }
        .dialog-backdrop {
          position: absolute;
          inset: 0;
          border: none;
          padding: 0;
          background: rgba(7, 59, 76, 0.35);
          cursor: default;
        }
        .dialog {
          position: relative;
          z-index: 1;
          width: min(440px, 100%);
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-5);
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
        }
        .dialog__title {
          margin: 0;
          font-size: var(--text-panel-title);
          font-weight: 600;
        }
      `}</style>
    </div>
  );
}
