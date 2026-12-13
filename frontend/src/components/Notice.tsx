import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

type NoticeItem = {
  id: number;
  message: string;
};

type NoticeContextValue = {
  notify: (message: string) => void;
};

const NoticeContext = createContext<NoticeContextValue | null>(null);

export function useNotice(): NoticeContextValue {
  const ctx = useContext(NoticeContext);
  if (!ctx) {
    return {
      notify: () => {
        /* no provider in tests */
      },
    };
  }
  return ctx;
}

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<NoticeItem[]>([]);

  const notify = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, message }]);
  }, []);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return (
    <NoticeContext.Provider value={{ notify }}>
      {children}
      <div className="notice-stack" aria-live="polite">
        {items.map((item) => (
          <NoticeToast
            key={item.id}
            message={item.message}
            onDone={() => dismiss(item.id)}
          />
        ))}
      </div>
      <style>{`
        .notice-stack {
          position: fixed;
          right: var(--space-5);
          bottom: var(--space-5);
          z-index: 60;
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
          max-width: min(360px, calc(100vw - 48px));
        }
      `}</style>
    </NoticeContext.Provider>
  );
}

function NoticeToast({
  message,
  onDone,
}: {
  message: string;
  onDone: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 4000);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="notice" role="status">
      {message}
      <style>{`
        .notice {
          background: var(--color-ink);
          color: #ffffff;
          border-radius: var(--radius-control);
          padding: var(--space-3) var(--space-4);
          font-size: var(--text-body);
          line-height: 1.4;
        }
      `}</style>
    </div>
  );
}
