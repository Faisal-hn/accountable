import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Contact,
  Handshake,
  Kanban,
  LayoutDashboard,
} from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/pipeline", label: "Pipeline", icon: Kanban },
  { to: "/deals", label: "Deals", icon: Handshake },
  { to: "/contacts", label: "Contacts", icon: Contact },
  { to: "/organizations", label: "Organizations", icon: Building2 },
] as const;

async function pingHealth(): Promise<boolean> {
  const response = await fetch("/api/health");
  if (!response.ok) throw new Error("health failed");
  return true;
}

export function Shell() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: pingHealth,
    retry: false,
    refetchInterval: (query) => (query.state.status === "error" ? 5000 : false),
  });

  const offline = health.isError;

  return (
    <div className="shell">
      <aside className="shell__nav">
        <div className="shell__wordmark">Accountable</div>
        <nav className="shell__links" aria-label="Main">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
            <NavLink
              key={item.to}
              to={item.to}
              end={"end" in item ? item.end : false}
              className={({ isActive }) =>
                isActive ? "shell__link shell__link--active" : "shell__link"
              }
            >
              <Icon size={18} aria-hidden />
              <span>{item.label}</span>
            </NavLink>
            );
          })}
        </nav>
      </aside>
      <div className="shell__main">
        {offline ? (
          <div className="shell__offline" role="alert">
            Can&apos;t reach Accountable. Check that npm run dev is still
            running, then refresh.
          </div>
        ) : null}
        <div className="shell__content">
          <Outlet />
        </div>
      </div>
      <style>{`
        .shell {
          display: flex;
          min-height: 100%;
        }
        .shell__nav {
          width: 220px;
          flex-shrink: 0;
          background: var(--color-panel);
          padding: var(--space-5) var(--space-3);
          display: flex;
          flex-direction: column;
          gap: var(--space-5);
        }
        .shell__wordmark {
          font-size: var(--text-page-title);
          font-weight: 600;
          color: var(--color-ink);
          padding: 0 var(--space-2);
        }
        .shell__links {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .shell__link {
          display: flex;
          align-items: center;
          gap: var(--space-2);
          padding: var(--space-2) var(--space-3);
          border-radius: var(--radius-control);
          color: var(--color-ink);
          text-decoration: none;
          font-size: var(--text-body);
        }
        .shell__link:hover {
          background: var(--color-mist);
        }
        .shell__link--active {
          background: var(--color-sea);
          color: var(--color-ink);
        }
        .shell__link--active:hover {
          background: var(--color-sea);
        }
        .shell__main {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
        }
        .shell__offline {
          background: var(--color-raspberry-text);
          color: #ffffff;
          padding: var(--space-3) var(--space-6);
          font-size: var(--text-body);
        }
        .shell__content {
          flex: 1;
          padding: var(--space-6);
        }
      `}</style>
    </div>
  );
}
