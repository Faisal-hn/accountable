import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  activitiesApi,
  ApiError,
  contactsApi,
  organizationsApi,
} from "../api/client";
import type { TimelineEntry } from "../api/types";
import {
  ActivityForm,
  type ActivityFormValues,
} from "../components/ActivityForm";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ContactForm } from "../components/ContactForm";
import { Dialog } from "../components/Dialog";
import { useNotice } from "../components/Notice";
import { Timeline } from "../components/Timeline";
import { contactDeleteMessage } from "../lib/contactCopy";
import { formatMoney } from "../lib/money";
import { contactStatusFill } from "../lib/statusPill";

export function Contact() {
  const { id } = useParams();
  const contactId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimelineEntry | null>(null);
  const [deleteActivityId, setDeleteActivityId] = useState<number | null>(null);
  const [preview, setPreview] = useState<{
    deal_count: number;
    activity_count: number;
  } | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [activityErrors, setActivityErrors] = useState<Record<string, string>>(
    {},
  );

  const detailQuery = useQuery({
    queryKey: ["contacts", contactId],
    queryFn: () => contactsApi.get(contactId),
    enabled: Number.isFinite(contactId),
  });

  const timelineQuery = useQuery({
    queryKey: ["contacts", contactId, "timeline"],
    queryFn: () => contactsApi.timeline(contactId),
    enabled: Number.isFinite(contactId),
  });

  const orgsQuery = useQuery({
    queryKey: ["organizations"],
    queryFn: organizationsApi.list,
  });

  const invalidate = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["contacts"] });
    await queryClient.invalidateQueries({ queryKey: ["contacts", contactId] });
    await queryClient.invalidateQueries({
      queryKey: ["contacts", contactId, "timeline"],
    });
    await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }, [queryClient, contactId]);

  const updateMutation = useMutation({
    mutationFn: (body: Parameters<typeof contactsApi.update>[1]) =>
      contactsApi.update(contactId, body),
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

  const deleteMutation = useMutation({
    mutationFn: () => contactsApi.remove(contactId),
    onSuccess: async () => {
      await invalidate();
      navigate("/contacts");
    },
    onError: (error: unknown) => {
      if (error instanceof ApiError) notify(error.message);
    },
  });

  const createActivityMutation = useMutation({
    mutationFn: (values: ActivityFormValues) =>
      activitiesApi.create({
        ...values,
        contact_id: contactId,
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
      const counts = await contactsApi.deletePreview(contactId);
      setPreview(counts);
      setDeleteOpen(true);
    } catch (error) {
      if (error instanceof ApiError) notify(error.message);
    }
  }

  if (detailQuery.isLoading) {
    return <p className="muted">Loading…</p>;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return <p className="muted">Contact not found.</p>;
  }

  const contact = detailQuery.data;
  const orgOptions = (orgsQuery.data ?? [])
    .map((org) => ({ id: org.id, name: org.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="contact-page">
      <div className="contact-page__header">
        <div>
          <div className="contact-page__title-row">
            <h1 className="page-title">{contact.name}</h1>
            <span
              className="status-pill"
              style={{ background: contactStatusFill(contact.status) }}
            >
              {contact.status}
            </span>
          </div>
          <div className="contact-page__meta">
            {contact.job_title ? <span>{contact.job_title}</span> : null}
            {contact.organization_id && contact.organization_name ? (
              <Link className="link" to={`/organizations/${contact.organization_id}`}>
                {contact.organization_name}
              </Link>
            ) : (
              <span className="muted">No organization</span>
            )}
            {contact.email ? (
              <a className="link" href={`mailto:${contact.email}`}>
                {contact.email}
              </a>
            ) : null}
            {contact.phone ? <span>{contact.phone}</span> : null}
          </div>
        </div>
        <div className="contact-page__actions">
          <button
            type="button"
            className="btn btn--ghost"
            aria-label={`Edit ${contact.name}`}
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
            aria-label={`Delete ${contact.name}`}
            onClick={openDelete}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="contact-page__columns">
        <section className="contact-page__section">
          <h2 className="contact-page__section-title">Deals</h2>
          {contact.deals.length === 0 ? (
            <p className="empty">No deals yet.</p>
          ) : (
            <ul className="contact-page__list">
              {contact.deals.map((deal) => (
                <li key={deal.id}>
                  <Link to={`/deals/${deal.id}`}>{deal.name}</Link>
                  <span className="muted">
                    {" "}
                    · {deal.stage} ·{" "}
                    <span className="mono">{formatMoney(deal.value)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="contact-page__section contact-page__timeline">
          <div className="contact-page__timeline-header">
            <h2 className="contact-page__section-title">Timeline</h2>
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
            showDealName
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
      </div>

      <Dialog title="Edit contact" open={editOpen} onClose={() => setEditOpen(false)}>
        <ContactForm
          initial={contact}
          organizations={orgOptions}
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
            ? contactDeleteMessage(
                contact.name,
                preview.deal_count,
                preview.activity_count,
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
        .contact-page {
          display: flex;
          flex-direction: column;
          gap: var(--space-5);
          max-width: 960px;
        }
        .contact-page__header {
          display: flex;
          justify-content: space-between;
          gap: var(--space-4);
          align-items: flex-start;
        }
        .contact-page__title-row {
          display: flex;
          align-items: center;
          gap: var(--space-3);
          flex-wrap: wrap;
        }
        .contact-page__meta {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-3);
          margin-top: var(--space-2);
          color: var(--color-muted);
          font-size: var(--text-body);
        }
        .contact-page__actions {
          display: flex;
          gap: var(--space-2);
          flex-shrink: 0;
        }
        .contact-page__columns {
          display: grid;
          grid-template-columns: minmax(220px, 280px) 1fr;
          gap: var(--space-4);
          align-items: start;
        }
        .contact-page__section {
          background: var(--color-panel);
          border-radius: var(--radius-panel);
          padding: var(--space-4);
        }
        .contact-page__section-title {
          margin: 0 0 var(--space-3);
          font-size: var(--text-panel-title);
          font-weight: 600;
        }
        .contact-page__timeline-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: var(--space-3);
          margin-bottom: var(--space-3);
        }
        .contact-page__timeline-header .contact-page__section-title {
          margin: 0;
        }
        .contact-page__list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
        }
        .contact-page__list a {
          color: var(--color-sea-text);
          text-decoration: none;
        }
        .contact-page__list a:hover {
          text-decoration: underline;
        }
        .status-pill {
          display: inline-block;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: var(--text-label);
          font-weight: 500;
          color: var(--color-ink);
        }
        .empty {
          margin: 0;
          font-family: var(--font-serif);
          color: var(--color-muted);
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
        @media (max-width: 720px) {
          .contact-page__columns {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
