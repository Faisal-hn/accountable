import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  Mail,
  NotebookPen,
  Phone,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { activitiesApi, ApiError, dashboardApi } from "../api/client";
import type {
  DashboardPayload,
  FollowUpItem,
  FunnelStage,
  TimelineEntry,
} from "../api/types";
import { useNotice } from "../components/Notice";
import {
  formatDashboardDate,
  formatDateTime,
  followUpLabel,
  greeting,
} from "../lib/dates";
import { formatAxisMoney, formatMoney } from "../lib/money";

const SEA_TEXT = "#05775A";
const MIDNIGHT = "#073B4C";
const GRID = "#E1E8EA";
const MUTED = "#4F6D77";

const FUNNEL_COLORS: Record<string, string> = {
  New: "#06D6A0",
  Qualified: "#FFC145",
  Proposal: "#F78C6B",
  Negotiation: "#118AB2",
};

function TypeIcon({ type }: { type: TimelineEntry["type"] }) {
  const props = { size: 16, strokeWidth: 2, "aria-hidden": true as const };
  if (type === "Call") return <Phone {...props} />;
  if (type === "Email") return <Mail {...props} />;
  if (type === "StageChange") return <ArrowRightLeft {...props} />;
  return <NotebookPen {...props} />;
}

function recordLink(item: {
  contact_id: number | null;
  deal_id: number | null;
  contact_name?: string | null;
  deal_name?: string | null;
}): { to: string; label: string } | null {
  if (item.deal_id != null) {
    return {
      to: `/deals/${item.deal_id}`,
      label: item.deal_name ?? "Deal",
    };
  }
  if (item.contact_id != null) {
    return {
      to: `/contacts/${item.contact_id}`,
      label: item.contact_name ?? "Contact",
    };
  }
  return null;
}

function SkeletonBlock({ height }: { height: number }) {
  return (
    <div
      className="dashboard__skeleton"
      style={{ height }}
      aria-hidden
    />
  );
}

function FigurePanel({
  label,
  value,
  hint,
  testId,
}: {
  label: string;
  value: string;
  hint: string;
  testId: string;
}) {
  return (
    <article className="dashboard__figure" data-testid={testId}>
      <div className="dashboard__figure-label">{label}</div>
      <div className="dashboard__figure-value mono">{value}</div>
      <p className="dashboard__figure-hint">{hint}</p>
    </article>
  );
}

function RevenueChart({ data }: { data: DashboardPayload["revenue_by_month"] }) {
  const hasWins = (data ?? []).some((row) => row.value > 0);
  if (!hasWins) {
    return <p className="dashboard__empty">No deals won in the last 12 months.</p>;
  }
  return (
    <div
      className="dashboard__chart-wrap dashboard__chart-wrap--revenue"
      data-testid="revenue-chart"
      role="img"
      aria-label="Revenue won by month, last 12 months"
    >
      <ResponsiveContainer width="100%" height={188}>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid
            stroke={GRID}
            vertical={false}
            strokeDasharray="0"
          />
          <XAxis
            dataKey="label"
            tick={{ fill: MUTED, fontSize: 11, fontFamily: "Instrument Sans, sans-serif" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v: number) => formatAxisMoney(v)}
            tick={{ fill: MUTED, fontSize: 11, fontFamily: "JetBrains Mono, monospace" }}
            axisLine={false}
            tickLine={false}
            width={44}
          />
          <Tooltip
            formatter={(value) => [formatMoney(Number(value ?? 0)), "Revenue"]}
            contentStyle={{
              borderRadius: 8,
              border: "none",
              boxShadow: "0 4px 12px rgba(7, 59, 76, 0.12)",
              fontFamily: "Instrument Sans, sans-serif",
              fontSize: 13,
            }}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke={SEA_TEXT}
            strokeWidth={2.5}
            dot={{ r: 3, fill: SEA_TEXT, strokeWidth: 0 }}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function DealsChart({ data }: { data: DashboardPayload["deals_by_month"] }) {
  const hasWins = (data ?? []).some((row) => row.count > 0);
  if (!hasWins) {
    return <p className="dashboard__empty">No deals won in the last 12 months.</p>;
  }
  return (
    <div
      className="dashboard__chart-wrap"
      data-testid="deals-chart"
      role="img"
      aria-label="Deals won by month, last 12 months"
    >
      <ResponsiveContainer width="100%" height={188}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} strokeDasharray="0" />
          <XAxis
            dataKey="label"
            tick={{ fill: MUTED, fontSize: 11, fontFamily: "Instrument Sans, sans-serif" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: MUTED, fontSize: 11, fontFamily: "JetBrains Mono, monospace" }}
            axisLine={false}
            tickLine={false}
            width={28}
          />
          <Tooltip
            formatter={(value) => [Number(value ?? 0), "Deals"]}
            contentStyle={{
              borderRadius: 8,
              border: "none",
              boxShadow: "0 4px 12px rgba(7, 59, 76, 0.12)",
              fontFamily: "Instrument Sans, sans-serif",
              fontSize: 13,
            }}
          />
          <Bar dataKey="count" fill={MIDNIGHT} radius={[3, 3, 0, 0]} maxBarSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function Funnel({ stages }: { stages: FunnelStage[] }) {
  const rows = stages ?? [];
  const maxValue = Math.max(0, ...rows.map((s) => s.value));
  const empty = rows.length === 0 || rows.every((s) => s.count === 0);
  return (
    <section
      className="dashboard__panel"
      aria-labelledby="funnel-title"
      data-testid="pipeline-funnel"
    >
      <h2 id="funnel-title" className="dashboard__panel-title">
        Pipeline by stage
      </h2>
      {empty ? (
        <p className="dashboard__empty">No open deals.</p>
      ) : (
        <div className="dashboard__funnel">
          {rows.map((row) => {
            const widthPct =
              maxValue > 0 ? Math.max(2, (row.value / maxValue) * 100) : 0;
            const color = FUNNEL_COLORS[row.stage] ?? MIDNIGHT;
            return (
              <div key={row.stage} className="dashboard__funnel-row">
                <div className="dashboard__funnel-stage">
                  <div className="dashboard__funnel-name">{row.stage}</div>
                  <div className="dashboard__funnel-meta">
                    {row.count} {row.count === 1 ? "deal" : "deals"}
                  </div>
                </div>
                <div className="dashboard__funnel-track">
                  <div
                    className="dashboard__funnel-bar"
                    style={{ width: `${widthPct}%`, background: color }}
                  />
                </div>
                <div className="dashboard__funnel-figs">
                  <div className="mono">{formatMoney(row.value)}</div>
                  <div className="dashboard__funnel-meta">
                    exp. {formatMoney(row.expected_revenue)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function Dashboard() {
  const now = new Date();
  const queryClient = useQueryClient();
  const { notify } = useNotice();

  const dashboardQuery = useQuery({
    queryKey: ["dashboard"],
    queryFn: dashboardApi.get,
  });

  const markDoneMutation = useMutation({
    mutationFn: (id: number) =>
      activitiesApi.update(id, { follow_up_done: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      await queryClient.invalidateQueries({ queryKey: ["deals"] });
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  const data = dashboardQuery.data;
  const loading = dashboardQuery.isLoading;
  const followUps = data?.follow_ups ?? [];
  const overdue = followUps.filter((item) => item.overdue);
  const upcoming = followUps.filter((item) => !item.overdue);
  const recent = data?.recent_activity ?? [];

  return (
    <div className="dashboard">
      <header className="dashboard__header">
        <p className="dashboard__date">{formatDashboardDate(now)}</p>
        <h1 className="dashboard__greeting">{greeting(now)}</h1>
      </header>

      {loading ? (
        <div className="dashboard__figures">
          <SkeletonBlock height={96} />
          <SkeletonBlock height={96} />
          <SkeletonBlock height={96} />
          <SkeletonBlock height={96} />
        </div>
      ) : data ? (
        <section className="dashboard__figures" aria-label="Figures">
          <FigurePanel
            label="Revenue won"
            value={formatMoney(data.revenue_won)}
            hint="Last 12 months"
            testId="figure-revenue-won"
          />
          <FigurePanel
            label="Deals won"
            value={String(data.deals_won)}
            hint="Last 12 months"
            testId="figure-deals-won"
          />
          <FigurePanel
            label="Open pipeline"
            value={formatMoney(data.open_pipeline_value)}
            hint={`${data.open_count} open deal${data.open_count === 1 ? "" : "s"}`}
            testId="figure-open-pipeline"
          />
          <FigurePanel
            label="Expected revenue"
            value={formatMoney(data.expected_revenue)}
            hint="Value times probability"
            testId="figure-expected-revenue"
          />
        </section>
      ) : null}

      <div className="dashboard__split">
        <div className="dashboard__main">
          {loading ? (
            <>
              <div className="dashboard__charts">
                <SkeletonBlock height={240} />
                <SkeletonBlock height={240} />
              </div>
              <SkeletonBlock height={200} />
            </>
          ) : data ? (
            <>
              <div className="dashboard__charts">
                <section
                  className="dashboard__panel"
                  aria-labelledby="revenue-chart-title"
                >
                  <h2 id="revenue-chart-title" className="dashboard__panel-title">
                    Revenue won by month
                  </h2>
                  <RevenueChart data={data.revenue_by_month} />
                </section>
                <section
                  className="dashboard__panel"
                  aria-labelledby="deals-chart-title"
                >
                  <h2 id="deals-chart-title" className="dashboard__panel-title">
                    Deals won by month
                  </h2>
                  <DealsChart data={data.deals_by_month} />
                </section>
              </div>
              <Funnel stages={data.funnel} />
            </>
          ) : null}
        </div>

        <div className="dashboard__rail">
          <section className="dashboard__panel" aria-labelledby="follow-ups-title">
            <h2 id="follow-ups-title" className="dashboard__panel-title">
              Follow-ups
            </h2>
            {loading ? (
              <SkeletonBlock height={120} />
            ) : followUps.length === 0 ? (
              <p className="dashboard__empty">No follow-ups due.</p>
            ) : (
              <div className="dashboard__follow-groups">
                {overdue.length > 0 ? (
                  <div>
                    <h3 className="dashboard__group-label dashboard__group-label--overdue">
                      Overdue
                    </h3>
                    <ul className="dashboard__list">
                      {overdue.map((item) => (
                        <FollowUpRow
                          key={item.id}
                          item={item}
                          onDone={() => markDoneMutation.mutate(item.id)}
                        />
                      ))}
                    </ul>
                  </div>
                ) : null}
                {upcoming.length > 0 ? (
                  <div>
                    <h3 className="dashboard__group-label">Next 14 days</h3>
                    <ul className="dashboard__list">
                      {upcoming.map((item) => (
                        <FollowUpRow
                          key={item.id}
                          item={item}
                          onDone={() => markDoneMutation.mutate(item.id)}
                        />
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <section
            className="dashboard__panel"
            aria-labelledby="recent-activity-title"
          >
            <h2 id="recent-activity-title" className="dashboard__panel-title">
              Recent activity
            </h2>
            {loading ? (
              <SkeletonBlock height={120} />
            ) : recent.length === 0 ? (
              <p className="dashboard__empty">No activity yet.</p>
            ) : (
              <ul className="dashboard__list">
                {recent.map((entry) => {
                  const link = recordLink(entry);
                  const isStage = entry.kind === "stage_change";
                  return (
                    <li
                      key={`${entry.kind}-${entry.id}`}
                      className="dashboard__recent-item"
                    >
                      <span
                        className={
                          isStage
                            ? "dashboard__recent-icon dashboard__recent-icon--stage"
                            : "dashboard__recent-icon"
                        }
                        aria-hidden
                      >
                        <TypeIcon type={entry.type} />
                      </span>
                      <div className="dashboard__recent-body">
                        <p className="dashboard__recent-desc">
                          {entry.description}
                        </p>
                        <p className="dashboard__recent-when">
                          {link ? (
                            <Link className="link" to={link.to}>
                              {link.label}
                            </Link>
                          ) : null}
                          {link ? " " : null}
                          <span className="mono">
                            {formatDateTime(entry.at)}
                          </span>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <style>{`
        .dashboard {
          display: flex;
          flex-direction: column;
          gap: var(--space-5);
        }
        .dashboard__header {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .dashboard__date {
          margin: 0;
          font-family: var(--font-mono);
          font-size: var(--text-label);
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--color-muted);
        }
        .dashboard__greeting {
          margin: 0;
          font-family: var(--font-serif);
          font-size: var(--text-greeting);
          font-weight: 400;
          line-height: 1.1;
          color: var(--color-ink);
        }
        .dashboard__figures {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: var(--space-4);
        }
        .dashboard__figure {
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-4);
        }
        .dashboard__figure-label {
          font-size: var(--text-label);
          font-weight: 600;
          color: var(--color-muted);
        }
        .dashboard__figure-value {
          font-size: var(--text-figure);
          line-height: 1.15;
          margin: var(--space-2) 0 var(--space-1);
        }
        .dashboard__figure-hint {
          margin: 0;
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .dashboard__split {
          display: grid;
          grid-template-columns: 1.7fr 0.85fr;
          gap: var(--space-4);
          align-items: start;
        }
        .dashboard__main {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
          min-width: 0;
        }
        .dashboard__charts {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: var(--space-4);
        }
        .dashboard__rail {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
          min-width: 0;
        }
        .dashboard__panel {
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-4);
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
        }
        .dashboard__panel-title {
          margin: 0;
          font-size: var(--text-panel-title);
          font-weight: 600;
        }
        .dashboard__chart-wrap {
          width: 100%;
          min-height: 188px;
        }
        .dashboard__chart-wrap--revenue {
          background: color-mix(in srgb, var(--color-sea) 12%, white);
          border-radius: var(--radius-card);
          padding-top: var(--space-1);
        }
        .dashboard__empty {
          margin: 0;
          font-family: var(--font-serif);
          color: var(--color-muted);
        }
        .dashboard__skeleton {
          background: color-mix(in srgb, var(--color-well) 80%, white);
          border-radius: var(--radius-panel);
          animation: dashboard-pulse 1.2s ease-in-out infinite;
        }
        @keyframes dashboard-pulse {
          0%, 100% { opacity: 0.55; }
          50% { opacity: 1; }
        }
        .dashboard__funnel {
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
        }
        .dashboard__funnel-row {
          display: grid;
          grid-template-columns: 132px 1fr 132px;
          align-items: center;
          gap: var(--space-3);
        }
        .dashboard__funnel-name {
          font-weight: 600;
        }
        .dashboard__funnel-meta {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .dashboard__funnel-track {
          background: var(--color-page);
          border-radius: 999px;
          height: 10px;
          overflow: hidden;
        }
        .dashboard__funnel-bar {
          height: 10px;
          border-radius: 999px;
        }
        .dashboard__funnel-figs {
          text-align: right;
        }
        .dashboard__follow-groups {
          display: flex;
          flex-direction: column;
          gap: var(--space-4);
        }
        .dashboard__group-label {
          margin: 4px 0 8px;
          font-size: 13px;
          font-weight: 600;
          color: var(--color-ink);
        }
        .dashboard__group-label--overdue {
          color: var(--color-raspberry-text);
        }
        .dashboard__list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 0;
        }
        .dashboard__follow-row,
        .dashboard__recent-item {
          display: grid;
          gap: 8px 12px;
          align-items: start;
          padding: 8px;
          border-radius: var(--radius-card);
        }
        .dashboard__follow-row {
          grid-template-columns: 16px 1fr;
        }
        .dashboard__follow-row:nth-child(even),
        .dashboard__recent-item:nth-child(even) {
          background: var(--color-tint);
        }
        .dashboard__check {
          width: 16px;
          height: 16px;
          margin: 2px 0 0;
          accent-color: var(--color-sea);
          cursor: pointer;
        }
        .dashboard__follow-body {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        .dashboard__follow-desc {
          margin: 0;
          font-size: var(--text-body);
        }
        .dashboard__follow-meta {
          margin: 0;
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .dashboard__follow-meta--late {
          color: var(--color-raspberry-text);
          font-weight: 600;
        }
        .dashboard__recent-item {
          grid-template-columns: 28px 1fr;
        }
        .dashboard__recent-icon {
          flex-shrink: 0;
          width: 28px;
          height: 28px;
          border-radius: 999px;
          background: var(--color-mist);
          color: var(--color-ink);
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .dashboard__recent-icon--stage {
          background: color-mix(in srgb, var(--color-sea) 28%, transparent);
          color: var(--color-ink);
        }
        .dashboard__recent-body {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        .dashboard__recent-desc {
          margin: 0;
          font-size: var(--text-body);
        }
        .dashboard__recent-when {
          margin: 0;
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .link {
          color: var(--color-sea-text);
          text-decoration: none;
          font-size: var(--text-label);
        }
        .link:hover {
          text-decoration: underline;
        }
        .mono {
          font-family: var(--font-mono);
        }
        @media (max-width: 1100px) {
          .dashboard__figures {
            grid-template-columns: repeat(2, 1fr);
          }
          .dashboard__split {
            grid-template-columns: 1fr;
          }
          .dashboard__charts {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 640px) {
          .dashboard__figures {
            grid-template-columns: 1fr;
          }
          .dashboard__funnel-row {
            grid-template-columns: 1fr;
            gap: var(--space-2);
          }
          .dashboard__funnel-figs {
            text-align: left;
          }
        }
      `}</style>
    </div>
  );
}

function FollowUpRow({
  item,
  onDone,
}: {
  item: FollowUpItem;
  onDone: () => void;
}) {
  const link = recordLink(item);
  const whenLabel = item.due_today
    ? "Today"
    : followUpLabel(item.follow_up_date);

  return (
    <li className="dashboard__follow-row">
      <input
        type="checkbox"
        className="dashboard__check"
        onChange={onDone}
        aria-label={`Mark follow-up done: ${item.description}`}
      />
      <div className="dashboard__follow-body">
        <p className="dashboard__follow-desc">{item.description}</p>
        <p className="dashboard__follow-meta">
          {link ? (
            <>
              <Link className="link" to={link.to}>
                {link.label}
              </Link>
              {" "}
            </>
          ) : null}
          <span
            className={
              item.overdue
                ? "dashboard__follow-meta--late"
                : "mono"
            }
          >
            {whenLabel}
          </span>
        </p>
      </div>
    </li>
  );
}
