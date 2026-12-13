import {
  ArrowRightLeft,
  Mail,
  NotebookPen,
  Pencil,
  Phone,
  Trash2,
} from "lucide-react";
import type { TimelineEntry } from "../api/types";
import { formatDateTime, formatDateValue } from "../lib/dates";

type TimelineProps = {
  entries: TimelineEntry[];
  loading?: boolean;
  onToggleFollowUp: (entry: TimelineEntry, done: boolean) => void;
  onEdit: (entry: TimelineEntry) => void;
  onDelete: (entry: TimelineEntry) => void;
  showDealName?: boolean;
};

function TypeIcon({ type }: { type: TimelineEntry["type"] }) {
  const props = { size: 16, strokeWidth: 2, "aria-hidden": true as const };
  if (type === "Call") return <Phone {...props} />;
  if (type === "Email") return <Mail {...props} />;
  if (type === "StageChange") return <ArrowRightLeft {...props} />;
  return <NotebookPen {...props} />;
}

export function Timeline({
  entries,
  loading = false,
  onToggleFollowUp,
  onEdit,
  onDelete,
  showDealName = false,
}: TimelineProps) {
  if (loading) {
    return <p className="muted">Loading…</p>;
  }

  if (entries.length === 0) {
    return <p className="timeline-empty">No activity yet.</p>;
  }

  return (
    <ul className="timeline">
      {entries.map((entry) => {
        const isStage = entry.kind === "stage_change";
        const label = entry.description;
        return (
          <li
            key={`${entry.kind}-${entry.id}`}
            className={
              isStage ? "timeline__item timeline__item--stage" : "timeline__item"
            }
          >
            <span
              className={
                isStage
                  ? "timeline__icon timeline__icon--stage"
                  : "timeline__icon"
              }
              aria-hidden
            >
              <TypeIcon type={entry.type} />
            </span>
            <div className="timeline__body">
              <div className="timeline__top">
                <p className="timeline__description">{label}</p>
                {!isStage ? (
                  <div className="timeline__actions">
                    <button
                      type="button"
                      className="timeline__icon-btn"
                      aria-label={`Edit ${label}`}
                      onClick={() => onEdit(entry)}
                    >
                      <Pencil size={16} strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      className="timeline__icon-btn"
                      aria-label={`Delete ${label}`}
                      onClick={() => onDelete(entry)}
                    >
                      <Trash2 size={16} strokeWidth={2} />
                    </button>
                  </div>
                ) : null}
              </div>
              {showDealName && entry.deal_name ? (
                <p className="timeline__deal">{entry.deal_name}</p>
              ) : null}
              <p className="timeline__when mono">{formatDateTime(entry.at)}</p>
              {!isStage && entry.follow_up_date ? (
                <label className="timeline__follow-up">
                  <input
                    type="checkbox"
                    checked={entry.follow_up_done}
                    onChange={(event) =>
                      onToggleFollowUp(entry, event.target.checked)
                    }
                    aria-label={`Mark follow-up done for ${label}`}
                  />
                  <span>
                    Follow-up {formatDateValue(entry.follow_up_date)}
                  </span>
                </label>
              ) : null}
            </div>
          </li>
        );
      })}
      <style>{`
        .timeline {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--space-3);
        }
        .timeline__item {
          display: flex;
          gap: var(--space-3);
          align-items: flex-start;
        }
        .timeline__icon {
          flex-shrink: 0;
          width: 28px;
          height: 28px;
          border-radius: var(--radius-control);
          background: var(--color-well);
          color: var(--color-ink);
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .timeline__icon--stage {
          background: color-mix(in srgb, var(--color-sea) 22%, white);
          color: var(--color-sea-text);
        }
        .timeline__body {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .timeline__top {
          display: flex;
          justify-content: space-between;
          gap: var(--space-2);
          align-items: flex-start;
        }
        .timeline__description {
          margin: 0;
          font-size: var(--text-body);
          color: var(--color-ink);
        }
        .timeline__deal {
          margin: 0;
          font-size: var(--text-label);
          color: var(--color-sea-text);
        }
        .timeline__when {
          margin: 0;
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .timeline__follow-up {
          display: inline-flex;
          align-items: center;
          gap: var(--space-2);
          font-size: var(--text-label);
          color: var(--color-muted);
          cursor: pointer;
        }
        .timeline__actions {
          display: flex;
          gap: var(--space-1);
          flex-shrink: 0;
        }
        .timeline__icon-btn {
          border: none;
          background: transparent;
          color: var(--color-muted);
          padding: var(--space-1);
          border-radius: var(--radius-control);
          cursor: pointer;
          display: inline-flex;
        }
        .timeline__icon-btn:hover {
          background: var(--color-well);
          color: var(--color-ink);
        }
        .timeline-empty {
          margin: 0;
          font-family: var(--font-serif);
          color: var(--color-muted);
        }
        .mono {
          font-family: var(--font-mono);
        }
        .muted {
          color: var(--color-muted);
        }
      `}</style>
    </ul>
  );
}
