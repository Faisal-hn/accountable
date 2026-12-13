import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  activitiesApi,
  ApiError,
  contactsApi,
  dealsApi,
  organizationsApi,
} from "../api/client";
import type { DealStage, TimelineEntry } from "../api/types";
import {
  ActivityForm,
  type ActivityFormValues,
} from "../components/ActivityForm";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { DealForm } from "../components/DealForm";
import { Dialog } from "../components/Dialog";
import { useNotice } from "../components/Notice";
import { Timeline } from "../components/Timeline";
import { dealDeleteMessage, dealMarkedNotice } from "../lib/dealCopy";
import { formatDateValue } from "../lib/dates";
import { formatMoney } from "../lib/money";
import { STAGES } from "../lib/stages";
import { stageFill, stageTextColor } from "../lib/statusPill";

export function Deal() {
  const { id } = useParams();
  const dealId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimelineEntry | null>(null);
  const [deleteActivityId, setDeleteActivityId] = useState<number | null>(null);
  const [preview, setPreview] = useState<{
    activity_count: number;
    stage_change_count: number;
  } | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [activityErrors, setActivityErrors] = useState<Record<string, string>>(
    {},
  );

  const detailQuery = useQuery({
    queryKey: ["deals", dealId],
    queryFn: () => dealsApi.get(dealId),
    enabled: Number.isFinite(dealId),
  });

  const timelineQuery = useQuery({
    queryKey: ["deals", dealId, "timeline"],
    queryFn: () => dealsApi.timeline(dealId),
    enabled: Number.isFinite(dealId),
  });

  const orgsQuery = useQuery({
    queryKey: ["organizations"],
    queryFn: organizationsApi.list,
  });

  const contactsQuery = useQuery({
    queryKey: ["contacts"],
    queryFn: contactsApi.list,
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["deals"] });
    await queryClient.invalidateQueries({ queryKey: ["deals", dealId] });
    await queryClient.invalidateQueries({
      queryKey: ["deals", dealId, "timeline"],
    });
    await queryClient.invalidateQueries({ queryKey: ["contacts"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient, dealId]);

  const updateMutation = useMutation({
    mutationFn: (body: Parameters<typeof dealsApi.update>[1]) =>
      dealsApi.update(dealId, body),
    onSuccess: async () => {
      setEditOpen(false);
      setServerErrors({});
      await invalidate();
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setServerErrors(error.fields);
      } else if (error instanceof ApiError) {
        notify(error.message);
      }
    },
  });

  const moveMutation = useMutation({
    mutationFn: (body: { stage: DealStage; index: number }) =>
      dealsApi.move(dealId, body),
    onSuccess: async (result) => {
      await invalidate();
      if (result.marked === "won" || result.marked === "lost") {
        notify(
          dealMarkedNotice({
            name: result.deal.name,
            marked: result.marked,
            closeDate: formatDateValue(result.close_date ?? result.deal.close_date ?? ""),
            contactBecameCustomer: result.contact_became_customer,
            contactName: result.contact_name,
          }),
        );
      }
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => dealsApi.remove(dealId),
    onSuccess: async () => {
      await invalidate();
      navigate("/deals");
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  const createActivityMutation = useMutation({
    mutationFn: (values: ActivityFormValues) =>
      activitiesApi.create({
        ...values,
        deal_id: dealId,
      }),
    onSuccess: async () => {
      setLogOpen(false);
      setActivityErrors({});
      await invalidate();
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setActivityErrors(error.fields);
      } else if (error instanceof ApiError) {
        notify(error.message);
      }
    },
  });

  const updateActivityMutation = useMutation({
    mutationFn: ({
      id: activityId,
      values,
    }: {
      id: number;
      values: ActivityFormValues | { follow_up_done: boolean };
    }) => activitiesApi.update(activityId, values),
    onSuccess: async () => {
      setEditingEntry(null);
      setActivityErrors({});
      await invalidate();
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError && Object.keys(error.fields).length) {
        setActivityErrors(error.fields);
      } else if (error instanceof ApiError) {
        notify(error.message);
      }
    },
  });

  const deleteActivityMutation = useMutation({
    mutationFn: (activityId: number) => activitiesApi.remove(activityId),
    onSuccess: async () => {
      setDeleteActivityId(null);
      await invalidate();
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  async function openDelete() {
    try {
      const counts = await dealsApi.deletePreview(dealId);
      setPreview(counts);
      setDeleteOpen(true);
    } catch (error) {
      if (error instanceof ApiError) notify(error.message);
    }
  }

  function moveTo(stage: DealStage) {
    if (!detailQuery.data || detailQuery.data.stage === stage) return;
    moveMutation.mutate({ stage, index: 0 });
  }

  if (detailQuery.isLoading) {
    return <p className="muted">Loading…</p>;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return <p className="muted">Deal not found.</p>;
  }

  const deal = detailQuery.data;
  const orgOptions = (orgsQuery.data ?? [])
    .map((org) => ({ id: org.id, name: org.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const contactOptions = (contactsQuery.data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    organization_id: c.organization_id,
  }));

  return (
    <div className="deal-page">
      <div className="deal-page__header">
        <div>
          <div className="deal-page__title-row">
            <h1 className="page-title">{deal.name}</h1>
            <span
              className="stage-pill"
              style={{
                background: stageFill(deal.stage),
                color: stageTextColor(deal.stage),
              }}
            >
              {deal.stage}
            </span>
            {deal.days_late != null ? (
              <span className="late-badge">
                Late, {deal.days_late} {deal.days_late === 1 ? "day" : "days"}
              </span>
            ) : null}
          </div>
        </div>
        <div className="deal-page__actions">
          <button
            type="button"
            className="btn btn--ghost"
            aria-label={`Edit ${deal.name}`}
            onClick={() => {
              setServerErrors({});
              setEditOpen(true);
            }}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn--danger-text"
            aria-label={`Delete ${deal.name}`}
            onClick={openDelete}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="deal-page__stage-row">
        <div className="deal-page__stages" role="group" aria-label="Stage">
          {STAGES.map((stage) => {
            const current = deal.stage === stage;
            return (
              <button
                key={stage}
                type="button"
                className={
                  current
                    ? "deal-page__stage deal-page__stage--current"
                    : "deal-page__stage"
                }
                style={
                  current
                    ? {
                        background: stageFill(stage),
                        color: stageTextColor(stage),
                      }
                    : undefined
                }
                aria-pressed={current}
                disabled={moveMutation.isPending || current}
                onClick={() => moveTo(stage)}
              >
                {stage}
              </button>
            );
          })}
        </div>
        <div className="deal-page__mark">
          <button
            type="button"
            className="btn btn--ghost"
            disabled={moveMutation.isPending || deal.stage === "Won"}
            onClick={() => moveTo("Won")}
          >
            Mark won
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            disabled={moveMutation.isPending || deal.stage === "Lost"}
            onClick={() => moveTo("Lost")}
          >
            Mark lost
          </button>
        </div>
      </div>

      <section className="deal-page__facts">
        <div className="deal-page__fact">
          <span className="deal-page__fact-label">Value</span>
          <span className="mono">{formatMoney(deal.value)}</span>
        </div>
        <div className="deal-page__fact">
          <span className="deal-page__fact-label">Probability</span>
          <span className="mono">
            {deal.probability}%
            {deal.probability_set_by_hand ? (
              <span className="hand-set"> Set by hand</span>
            ) : null}
          </span>
        </div>
        <div className="deal-page__fact">
          <span className="deal-page__fact-label">Expected revenue</span>
          <span className="mono">{formatMoney(deal.expected_revenue)}</span>
        </div>
        <div className="deal-page__fact">
          <span className="deal-page__fact-label">Close date</span>
          <span className="mono">
            {deal.close_date ? formatDateValue(deal.close_date) : "—"}
          </span>
        </div>
        <div className="deal-page__fact">
          <span className="deal-page__fact-label">Organization</span>
          {deal.organization_id && deal.organization_name ? (
            <Link className="link" to={`/organizations/${deal.organization_id}`}>
              {deal.organization_name}
            </Link>
          ) : (
            <span className="muted">No organization</span>
          )}
        </div>
        <div className="deal-page__fact">
          <span className="deal-page__fact-label">Main contact</span>
          {deal.main_contact_id && deal.main_contact_name ? (
            <Link className="link" to={`/contacts/${deal.main_contact_id}`}>
              {deal.main_contact_name}
            </Link>
          ) : (
            <span className="muted">None</span>
          )}
        </div>
      </section>

      <section className="deal-page__timeline">
        <div className="deal-page__timeline-header">
          <h2 className="deal-page__section-title">Timeline</h2>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setActivityErrors({});
              setLogOpen(true);
            }}
          >
            Log activity
          </button>
        </div>
        <Timeline
          entries={timelineQuery.data ?? []}
          loading={timelineQuery.isLoading}
          onToggleFollowUp={(entry, done) => {
            updateActivityMutation.mutate({
              id: entry.id,
              values: { follow_up_done: done },
            });
          }}
          onEdit={(entry) => {
            setActivityErrors({});
            setEditingEntry(entry);
          }}
          onDelete={(entry) => setDeleteActivityId(entry.id)}
        />
      </section>

      <Dialog title="Edit deal" open={editOpen} onClose={() => setEditOpen(false)}>
        <DealForm
          initial={deal}
          organizations={orgOptions}
          contacts={contactOptions}
          allowEmptyOrganization={deal.organization_id == null}
          submitLabel="Save"
          serverErrors={serverErrors}
          onCancel={() => setEditOpen(false)}
          onSubmit={async (values) => {
            await updateMutation.mutateAsync(values);
          }}
        />
      </Dialog>

      <Dialog
        title="Log activity"
        open={logOpen}
        onClose={() => setLogOpen(false)}
      >
        <ActivityForm
          submitLabel="Save"
          serverErrors={activityErrors}
          onCancel={() => setLogOpen(false)}
          onSubmit={async (values) => {
            await createActivityMutation.mutateAsync(values);
          }}
        />
      </Dialog>

      <Dialog
        title="Edit activity"
        open={editingEntry !== null}
        onClose={() => setEditingEntry(null)}
      >
        {editingEntry ? (
          <ActivityForm
            initial={{
              type:
                editingEntry.type === "StageChange" ? "Note" : editingEntry.type,
              description: editingEntry.description,
              occurred_at: editingEntry.at,
              follow_up_date: editingEntry.follow_up_date,
            }}
            submitLabel="Save"
            serverErrors={activityErrors}
            onCancel={() => setEditingEntry(null)}
            onSubmit={async (values) => {
              await updateActivityMutation.mutateAsync({
                id: editingEntry.id,
                values,
              });
            }}
          />
        ) : null}
      </Dialog>

      <ConfirmDelete
        open={deleteOpen && preview !== null}
        message={
          preview
            ? dealDeleteMessage(
                deal.name,
                preview.activity_count,
                preview.stage_change_count,
              )
            : ""
        }
        onCancel={() => {
          setDeleteOpen(false);
          setPreview(null);
        }}
        onConfirm={() => deleteMutation.mutate()}
        busy={deleteMutation.isPending}
      />

      <ConfirmDelete
        open={deleteActivityId !== null}
        message="Delete this activity? This can't be undone."
        onCancel={() => setDeleteActivityId(null)}
        onConfirm={() => {
          if (deleteActivityId != null) {
            deleteActivityMutation.mutate(deleteActivityId);
          }
        }}
        busy={deleteActivityMutation.isPending}
      />

      <style>{`
        .deal-page {
          display: flex;
          flex-direction: column;
          gap: var(--space-5);
          max-width: 960px;
        }
        .deal-page__header {
          display: flex;
          justify-content: space-between;
          gap: var(--space-4);
          align-items: flex-start;
        }
        .deal-page__title-row {
          display: flex;
          align-items: center;
          gap: var(--space-3);
          flex-wrap: wrap;
        }
        .deal-page__actions {
          display: flex;
          gap: var(--space-2);
          flex-shrink: 0;
        }
        .deal-page__stage-row {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-3);
          align-items: center;
          justify-content: space-between;
        }
        .deal-page__stages {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-2);
        }
        .deal-page__stage {
          border: none;
          border-radius: 999px;
          padding: 4px 12px;
          font-size: var(--text-label);
          background: var(--color-well);
          color: var(--color-ink);
          cursor: pointer;
        }
        .deal-page__stage:disabled:not(.deal-page__stage--current) {
          opacity: 0.6;
          cursor: default;
        }
        .deal-page__stage--current {
          font-weight: 500;
          cursor: default;
        }
        .deal-page__mark {
          display: flex;
          gap: var(--space-2);
        }
        .deal-page__facts {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
          gap: var(--space-4);
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-4);
        }
        .deal-page__fact {
          display: flex;
          flex-direction: column;
          gap: var(--space-1);
        }
        .deal-page__fact-label {
          font-size: var(--text-label);
          color: var(--color-muted);
        }
        .deal-page__timeline {
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-4);
        }
        .deal-page__timeline-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: var(--space-3);
          margin-bottom: var(--space-3);
        }
        .deal-page__section-title {
          margin: 0;
          font-size: var(--text-panel-title);
          font-weight: 600;
        }
        .stage-pill {
          display: inline-block;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: var(--text-label);
          font-weight: 500;
        }
        .late-badge {
          color: var(--color-raspberry-text);
          font-size: var(--text-label);
          font-weight: 500;
        }
        .hand-set {
          color: var(--color-marigold-text);
          font-family: var(--font-sans);
          font-size: var(--text-label);
        }
        .muted {
          color: var(--color-muted);
        }
        .mono {
          font-family: var(--font-mono);
        }
        .link {
          color: var(--color-sea-text);
          text-decoration: none;
        }
        .link:hover {
          text-decoration: underline;
        }
        .btn {
          border: none;
          border-radius: var(--radius-control);
          padding: var(--space-2) var(--space-4);
          font-size: var(--text-body);
          cursor: pointer;
          background: transparent;
        }
        .btn:disabled {
          opacity: 0.55;
          cursor: default;
        }
        .btn--ghost {
          background: var(--color-well);
          color: var(--color-ink);
        }
        .btn--primary {
          background: var(--color-sea);
          color: var(--color-ink);
          font-weight: 500;
        }
        .btn--danger-text {
          color: var(--color-raspberry-text);
        }
      `}</style>
    </div>
  );
}
